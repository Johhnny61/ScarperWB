// Reference: javascript_websocket blueprint for WebSocket setup
import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
// @ts-ignore - types are optional
import multer from "multer";
import type { Request } from "express";
import { findContactSmart } from "./userbox";
import { WildberriesScraper } from "./scraper.ts";
import { ScraperScheduler } from "./scheduler";
import { insertScrapingConfigSchema } from "@shared/schema";
import { log } from "./vite";

// Store active scraper instance
let activeScraper: WildberriesScraper | null = null;
let activeSessionId: string | null = null;
let scheduler: ScraperScheduler | null = null;

// WebSocket clients
const wsClients = new Set<WebSocket>();

export async function registerRoutes(app: Express): Promise<Server> {
  const httpServer = createServer(app);
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

  // WebSocket server setup - on distinct path to avoid conflict with Vite HMR
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  log('WebSocket server initialized on path /ws', 'websocket');

  wss.on('connection', (ws: WebSocket) => {
    log('Client connected', 'websocket');
    wsClients.add(ws);

    ws.on('message', (message: string) => {
      try {
        const data = JSON.parse(message.toString());
        if (data.type === 'subscribe') {
          log(`Client subscribed to session: ${data.sessionId}`, 'websocket');
        }
      } catch (e) {
        log(`Message error: ${e}`, 'websocket');
      }
    });

    ws.on('close', () => {
      log('Client disconnected', 'websocket');
      wsClients.delete(ws);
    });
  });

  // Broadcast to all connected WebSocket clients
  function broadcast(data: any) {
    const message = JSON.stringify(data);
    wsClients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  }

  // Initialize scheduler
  scheduler = new ScraperScheduler(wsClients, broadcast);
  scheduler.start();

  // Helper: загрузить продавцов с WB и импортировать в БД под указанную сессию
  async function fetchAndImportSellersForSession(config: any, sessionId: string) {
    const nameToCode: Record<string, number> = {
      'кыргызстан': 15000126,
      'киргизия': 15000126,
      'россия': 15000203,
      'албания': 15000056,
      'армения': 15000060,
      'бангладеш': 15000055,
      'беларусь': 15001048,
      'белорусь': 15001048,
      'бельгия': 15000061,
      'бенин': 15000057,
    };
    const query = String(config.searchUrl || '').trim();
    const countriesStr = String(config.countries || '').trim();
    const countryCodes = countriesStr
      .split(',')
      .map((s: string) => s.trim().toLowerCase())
      .map((n: string) => nameToCode[n])
      .filter(Boolean) as number[];

    log(`[import] query="${query}" codes=[${countryCodes.join(',')}]`, 'scraper');
    try {
      const startLog = await storage.createLog({ sessionId, level: 'info', message: `[import] start: query="${query}" codes=[${countryCodes.join(',')}]`, timestamp: new Date() });
      broadcast({ type: 'log', sessionId, data: startLog });
    } catch {}
    if (!query || countryCodes.length === 0) {
      await storage.createLog({ sessionId, level: 'error', message: `Импорт пропущен: пустой запрос или не выбраны страны`, timestamp: new Date() });
      return 0;
    }

    const aggregated: Map<number, { id: number; name: string }> = new Map();
    const encodedQuery = encodeURIComponent(query);
    const baseUrl = "https://u-search.wb.ru/exactmatch/sng/common/v18/search";
    for (const code of countryCodes) {
      const url = `${baseUrl}?ab_testing=false&appType=1&curr=rub&dest=286&f14177451=${code}&filters=ffsupplier&hide_dflags=131072&hide_dtype=11&lang=ru&query=${encodedQuery}&resultset=filters&spp=30&suppressSpellcheck=false`;
      log(`[import] WB request: ${url}`, 'scraper');
      const resp = await fetch(url, { method: 'GET' });
      if (!resp.ok) throw new Error(`WB request failed (${resp.status})`);
      const json = await resp.json();
      const filters = json?.data?.filters || [];
      const supplier = Array.isArray(filters) ? filters.find((f: any) => f.key === 'fsupplier') : null;
      const items = supplier?.items || [];
      for (const it of items) {
        if (it?.id && it?.name) {
          if (!aggregated.has(it.id)) aggregated.set(it.id, { id: it.id, name: String(it.name).trim() });
        }
      }
    }

    const fs = await import('fs');
    const combined = { metadata: { query, countryCodes }, data: { filters: [{ name: 'Продавец', key: 'fsupplier', maxselect: 20, items: Array.from(aggregated.values()) }] } };
    fs.writeFileSync('server/sellers.txt', JSON.stringify(combined), 'utf-8');
    log(`[import] saved server/sellers.txt with ${aggregated.size} sellers`, 'scraper');
    try {
      const savedLog = await storage.createLog({ sessionId, level: 'info', message: `[import] saved sellers.txt with ${aggregated.size} sellers`, timestamp: new Date() });
      broadcast({ type: 'log', sessionId, data: savedLog });
    } catch {}

    let imported = 0;
    for (const s of Array.from(aggregated.values())) {
      const inserted = await storage.createSeller({ wbId: String(s.id), wbName: s.name, sessionId } as any);
      if (!inserted) await storage.updateSellerByWbId(String(s.id), { sessionId }); else imported++;
    }
    const doneLog = await storage.createLog({ sessionId, level: 'info', message: `Импортировано продавцов: ${imported}`, timestamp: new Date() });
    broadcast({ type: 'log', sessionId, data: doneLog });
    return imported;
  }

  // GET /api/config - Get latest configuration
  app.get("/api/config", async (req, res) => {
    try {
      const config = await storage.getLatestConfig();
      if (config) {
        res.json(config);
      } else {
        res.status(404).json({ message: "No configuration found" });
      }
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/configs - Get all configurations
  app.get("/api/configs", async (req, res) => {
    try {
      const configs = await storage.getAllConfigs();
      res.json(configs);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // POST /api/config - Save configuration
  app.post("/api/config", async (req, res) => {
    try {
      const validated = insertScrapingConfigSchema.parse(req.body);
      const config = await storage.createOrUpdateConfig(validated);
      res.json(config);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // POST /api/scraping/start - Start scraping (resume if same config)
  app.post("/api/scraping/start", async (req, res) => {
    try {
      if (activeScraper) {
        return res.status(400).json({ message: "Scraping already in progress" });
      }

      const config = await storage.getLatestConfig();
      if (!config) {
        return res.status(400).json({ message: "No configuration found. Please save configuration first." });
      }

      // Try to resume if last session for this config ended with error (stopped by user)
      const lastSession = await storage.getLastSessionByConfig(config.id);
      let session = lastSession && lastSession.status !== 'completed'
        ? lastSession
        : await storage.createSession({
            status: "running",
            configId: config.id,
            startedAt: new Date(),
          });

      activeSessionId = session.id;
      activeScraper = new WildberriesScraper();

      // Start scraping in background
      (async () => {
        try {
          const runCommonCallbacks = {
            onLog: async (level: any, message: string) => {
              const log = await storage.createLog({
                sessionId: session.id,
                level,
                message,
                timestamp: new Date(),
              });
              broadcast({ type: 'log', sessionId: session.id, data: log });
            },
            onProgress: async (data: any) => {
              await storage.updateSession(session.id, {
                totalSellers: data.totalSellers,
                processedSellers: data.processedSellers,
                qualifiedSellers: data.qualifiedSellers,
              });
              broadcast({ type: 'session_update', sessionId: session.id });
              broadcast({ type: 'seller_update', sessionId: session.id });
            }
          };

          if (lastSession && lastSession.status !== 'completed') {
            // Резюмируем: если продавцов нет — импорт, затем стандартный старт
            const existing = await storage.getSellersBySession(session.id);
            if (!existing || existing.length === 0) {
              await fetchAndImportSellersForSession(config, session.id);
            }
          } else {
            // Новая конфигурация: импорт перед стартом
            await fetchAndImportSellersForSession(config, session.id);
          }

          // Унифицированный запуск скрапера (сам обрабатывает из БД)
          await activeScraper!.start({
            sessionId: session.id,
            config: config as any,
            ...runCommonCallbacks,
          } as any);

          // Mark as completed
          await storage.updateSession(session.id, {
            status: "completed",
            completedAt: new Date(),
          });
          
          // Fetch updated session to get accurate summary
          const finalSession = await storage.getSession(session.id);
          
          broadcast({ type: 'session_update', sessionId: session.id });
          
          // Send completion notification with summary
          if (finalSession) {
            broadcast({ 
              type: 'completion', 
              sessionId: session.id,
              summary: {
                totalSellers: finalSession.totalSellers || 0,
                processedSellers: finalSession.processedSellers || 0,
                qualifiedSellers: finalSession.qualifiedSellers || 0,
              }
            });
          }

        } catch (error: any) {
          await storage.updateSession(session.id, {
            status: "error",
            errorMessage: error.message,
            completedAt: new Date(),
          });
          await storage.createLog({
            sessionId: session.id,
            level: "error",
            message: `Scraping failed: ${error.message}`,
            timestamp: new Date(),
          });
          broadcast({ type: 'session_update', sessionId: session.id });
        } finally {
          activeScraper = null;
          activeSessionId = null;
        }
      })();

      res.json({ sessionId: session.id });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // (удалено) отдельный импорт и запуск

  // POST /api/scraping/stop - Stop scraping
  app.post("/api/scraping/stop", async (req, res) => {
    try {
      if (!activeScraper || !activeSessionId) {
        return res.status(400).json({ message: "No active scraping session" });
      }

      await activeScraper.stop();
      await storage.updateSession(activeSessionId, {
        status: "error",
        errorMessage: "Stopped by user",
        completedAt: new Date(),
      });

      broadcast({ type: 'session_update', sessionId: activeSessionId });

      activeScraper = null;
      activeSessionId = null;

      res.json({ message: "Scraping stopped" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/sessions - Get all sessions
  app.get("/api/sessions", async (req, res) => {
    try {
      const sessions = await storage.getAllSessions();
      res.json(sessions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/session/:id - Get session data
  app.get("/api/session/:id", async (req, res) => {
    try {
      const session = await storage.getSession(req.params.id);
      if (session) {
        res.json(session);
      } else {
        res.status(404).json({ message: "Session not found" });
      }
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/sellers/:sessionId - Get sellers by session
  app.get("/api/sellers/:sessionId", async (req, res) => {
    try {
      const sellers = await storage.getSellersBySession(req.params.sessionId);
      res.json(sellers);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/sellers/:sessionId/export - Export sellers to XLSX
  app.get("/api/sellers/:sessionId/export", async (req, res) => {
    try {
      const sellers = await storage.getSellersBySession(req.params.sessionId);
      
      if (sellers.length === 0) {
        return res.status(404).json({ message: "No sellers found for this session" });
      }

      // Import XLSX library
      const XLSX = await import('xlsx');

      // Prepare data for XLSX (with contacts)
      const worksheetData = sellers.map(seller => ({
        "Продавец": seller.wbName,
        "WB ID": seller.wbId,
        "Ссылка WB": seller.wbLink || "",
        "ИНН": seller.inn || "",
        "Название компании": seller.firmName || "",
        "Адрес": seller.firmAddress || "",
        "Продаж": seller.totalSales || 0,
        "Месяцев на платформе": seller.monthsOnPlatform || 0,
        "Продаж/месяц": seller.salesPerMonth || 0,
        "Прошел порог": seller.meetsThreshold ? "Да" : "Нет",
        "Телефоны": seller.contactPhones || "",
        "Emails": seller.contactEmails || ""
      }));

      // Create workbook and worksheet
      const workbook = XLSX.utils.book_new();
      const worksheet = XLSX.utils.json_to_sheet(worksheetData);

      // Set column widths
      const columnWidths = [
        { wch: 30 }, // Продавец
        { wch: 15 }, // WB ID
        { wch: 50 }, // Ссылка WB
        { wch: 15 }, // ИНН
        { wch: 40 }, // Название компании
        { wch: 50 }, // Адрес
        { wch: 12 }, // Продаж
        { wch: 20 }, // Месяцев на платформе
        { wch: 15 }, // Продаж/месяц
        { wch: 15 }, // Прошел порог
        { wch: 25 }, // Телефоны
        { wch: 30 }, // Emails
      ];
      worksheet['!cols'] = columnWidths;

      // Add worksheet to workbook
      XLSX.utils.book_append_sheet(workbook, worksheet, "Продавцы");

      // Generate XLSX buffer
      const xlsxBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

      // Set headers for file download
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="sellers_${req.params.sessionId}.xlsx"`);
      res.setHeader('Content-Length', xlsxBuffer.length);
      
      // Send XLSX file
      res.send(xlsxBuffer);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/logs/:sessionId - Get logs by session
  app.get("/api/logs/:sessionId", async (req, res) => {
    try {
      const logs = await storage.getLogsBySession(req.params.sessionId);
      res.json(logs);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // POST /api/contacts/search - Start contacts search for current config or uploaded list
  app.post("/api/contacts/search", async (req, res) => {
    try {
      const latestConfig = await storage.getLatestConfig();
      if (!latestConfig) return res.status(400).json({ message: 'No configuration found' });

      // get last session sellers for this config
      const lastSession = await storage.getLastSessionByConfig(latestConfig.id);
      if (!lastSession) return res.status(400).json({ message: 'No session for configuration' });
      const sellers = await storage.getSellersBySession(lastSession.id);

      let updated = 0;
      for (const s of sellers) {
        if (s.contactPhones || s.contactEmails) continue;
        const query = s.inn || s.firmName || s.wbName;
        if (!query) continue;
        try {
          const result = await findContactSmart(String(query));
          if (result?.found && result.result) {
            const phones = Array.isArray(result.result.phone) ? result.result.phone.join(', ') : '';
            const emails = Array.isArray(result.result.email) ? result.result.email.join(', ') : '';
            await storage.updateSeller(s.id, { contactPhones: phones, contactEmails: emails, contactsFoundAt: new Date() });
            updated++;
          }
        } catch {}
      }

      res.json({ updated, total: sellers.length });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // POST /api/contacts/upload - Upload XLSX file and return parsed INNs by chosen header
  app.post("/api/contacts/upload", upload.single('file'), async (req: any, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const rows: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const headers = Object.keys(rows[0] || {});
      res.json({ headers, sample: rows.slice(0, 5) });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // POST /api/contacts/search/uploaded - run contacts search using uploaded file data
  app.post("/api/contacts/search/uploaded", async (req, res) => {
    try {
      // expected body: { rows: any[], innHeader: string }
      const { rows, innHeader } = req.body as { rows: any[]; innHeader: string };
      if (!rows?.length || !innHeader) return res.status(400).json({ message: 'rows and innHeader required' });
      const enriched = [] as any[];
      for (const r of rows) {
        const q = String(r[innHeader] || '').trim();
        if (!q) { enriched.push({ ...r, contactPhones: '', contactEmails: '' }); continue; }
        try {
          const result = await findContactSmart(q);
          const phones = result?.found && Array.isArray(result.result?.phone) ? result.result.phone.join(', ') : '';
          const emails = result?.found && Array.isArray(result.result?.email) ? result.result.email.join(', ') : '';
          enriched.push({ ...r, contactPhones: phones, contactEmails: emails });
        } catch {
          enriched.push({ ...r, contactPhones: '', contactEmails: '' });
        }
      }
      res.json({ count: enriched.length, rows: enriched });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // In-memory jobs for uploaded enrichment
  type UploadJob = {
    id: string;
    createdAt: Date;
    status: "running" | "completed" | "error";
    total: number;
    processed: number;
    foundPhones: number;
    foundEmails: number;
    errorMessage?: string;
    headers: string[];
    rows: any[]; // enriched rows stored here when done (or progressively if needed)
  };
  const uploadedJobs = new Map<string, UploadJob>();

  // POST /api/contacts/search/uploaded/start - start async enrichment job
  app.post("/api/contacts/search/uploaded/start", async (req, res) => {
    try {
      const { rows, innHeader } = req.body as { rows: any[]; innHeader: string };
      if (!rows?.length || !innHeader) return res.status(400).json({ message: 'rows and innHeader required' });
      const jobId = Math.random().toString(36).slice(2);
      const job: UploadJob = {
        id: jobId,
        createdAt: new Date(),
        status: "running",
        total: rows.length,
        processed: 0,
        foundPhones: 0,
        foundEmails: 0,
        headers: Object.keys(rows[0] || {}),
        rows: [],
      };
      uploadedJobs.set(jobId, job);

      // Run async
      (async () => {
        try {
          for (const r of rows) {
            const q = String(r[innHeader] || '').trim();
            let phones = '';
            let emails = '';
            if (q) {
              try {
                const result = await findContactSmart(q);
                if (result?.found) {
                  if (Array.isArray(result.result?.phone)) phones = result.result.phone.join(', ');
                  if (Array.isArray(result.result?.email)) emails = result.result.email.join(', ');
                }
              } catch {}
            }
            if (phones) job.foundPhones++;
            if (emails) job.foundEmails++;
            job.rows.push({ ...r, contactPhones: phones, contactEmails: emails });
            job.processed++;
          }
          job.status = "completed";
        } catch (e: any) {
          job.status = "error";
          job.errorMessage = e?.message || String(e);
        }
      })();

      res.json({ jobId, total: job.total });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/contacts/uploaded/:jobId/status - poll status
  app.get("/api/contacts/uploaded/:jobId/status", async (req, res) => {
    const job = uploadedJobs.get(req.params.jobId);
    if (!job) return res.status(404).json({ message: 'Job not found' });
    res.json({
      id: job.id,
      status: job.status,
      total: job.total,
      processed: job.processed,
      foundPhones: job.foundPhones,
      foundEmails: job.foundEmails,
      errorMessage: job.errorMessage,
      createdAt: job.createdAt,
    });
  });

  // GET /api/contacts/uploaded/:jobId/export - download enriched XLSX
  app.get("/api/contacts/uploaded/:jobId/export", async (req, res) => {
    try {
      const job = uploadedJobs.get(req.params.jobId);
      if (!job) return res.status(404).json({ message: 'Job not found' });
      if (job.status !== 'completed') return res.status(400).json({ message: 'Job is not completed' });
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(job.rows);
      ws['!cols'] = (job.headers || []).map(() => ({ wch: 20 }));
      XLSX.utils.book_append_sheet(wb, ws, 'Enriched');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="contacts_${job.id}.xlsx"`);
      res.send(buf);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/contacts/test?q=... - Test single query via Userbox
  app.get("/api/contacts/test", async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) return res.status(400).json({ message: 'q required' });
      const result = await findContactSmart(q);
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  return httpServer;
}
