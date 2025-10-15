// Reference: javascript_websocket blueprint for WebSocket setup
import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import multer from "multer";
import type { Request } from "express";
import { findContactSmart } from "./userbox";
import { WildberriesScraper } from "./scraper";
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
          await activeScraper!.start({
            sessionId: session.id,
            config,
            onLog: async (level, message) => {
              const log = await storage.createLog({
                sessionId: session.id,
                level,
                message,
                timestamp: new Date(),
              });
              broadcast({ type: 'log', sessionId: session.id, data: log });
            },
            onProgress: async (data) => {
              await storage.updateSession(session.id, {
                totalSellers: data.totalSellers,
                processedSellers: data.processedSellers,
                qualifiedSellers: data.qualifiedSellers,
              });
              broadcast({ type: 'session_update', sessionId: session.id });
              broadcast({ type: 'seller_update', sessionId: session.id });
            },
          });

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
  app.post("/api/contacts/upload", upload.single('file'), async (req: Request, res) => {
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
      // Placeholder enrichment: just return rows with empty contacts
      const enriched = rows.map(r => ({ ...r, contactPhones: '', contactEmails: '' }));
      res.json({ count: enriched.length, rows: enriched });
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
