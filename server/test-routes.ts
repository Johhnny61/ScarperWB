// Test routes with in-memory storage for WebSocket testing
import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { memoryStorage } from "./memory-storage";
import { log } from "./vite";

// Store active scraper instance
let activeScraper: any = null;
let activeSessionId: string | null = null;

// WebSocket clients
const wsClients = new Set<WebSocket>();

export async function registerTestRoutes(app: Express): Promise<Server> {
  const httpServer = createServer(app);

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

  // GET /api/config - Get latest configuration
  app.get("/api/config", async (req, res) => {
    try {
      const config = await memoryStorage.getLatestConfig();
      if (config) {
        res.json(config);
      } else {
        // Return default config for testing
        const defaultConfig = {
          id: "default",
          searchUrl: "https://www.wildberries.ru/catalog/0/search.aspx?search=test",
          countries: "RU",
          minSalesPerMonth: 500,
          schedulerEnabled: false,
          scheduleIntervalHours: 24,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        res.json(defaultConfig);
      }
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // POST /api/config - Save configuration
  app.post("/api/config", async (req, res) => {
    try {
      const config = await memoryStorage.createOrUpdateConfig(req.body);
      res.json(config);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // POST /api/scraping/start - Start scraping (test version)
  app.post("/api/scraping/start", async (req, res) => {
    try {
      if (activeScraper) {
        return res.status(400).json({ message: "Scraping already in progress" });
      }

      // Create new session
      const session = await memoryStorage.createSession({
        status: "running",
        configId: "default",
        startedAt: new Date(),
      });

      activeSessionId = session.id;

      // Simulate scraping process
      (async () => {
        try {
          // Simulate logs
          const logMessages = [
            { level: "info", message: "Начинаем скрапинг Wildberries..." },
            { level: "info", message: "Подключение к базе данных..." },
            { level: "success", message: "База данных подключена успешно" },
            { level: "info", message: "Поиск продавцов..." },
            { level: "info", message: "Найдено 150 продавцов" },
            { level: "info", message: "Обработка продавца 1/150..." },
            { level: "info", message: "Обработка продавца 2/150..." },
            { level: "success", message: "Продавец 1 прошел проверку" },
            { level: "info", message: "Обработка продавца 3/150..." },
            { level: "warning", message: "Продавец 2 не прошел проверку (мало продаж)" },
            { level: "info", message: "Обработка продавца 4/150..." },
            { level: "success", message: "Продавец 3 прошел проверку" },
          ];

          for (let i = 0; i < logMessages.length; i++) {
            const logMsg = logMessages[i];
            const log = await memoryStorage.createLog({
              sessionId: session.id,
              level: logMsg.level as any,
              message: logMsg.message,
              timestamp: new Date(),
            });
            broadcast({ type: 'log', sessionId: session.id, data: log });
            
            // Update session progress
            await memoryStorage.updateSession(session.id, {
              totalSellers: 150,
              processedSellers: i + 1,
              qualifiedSellers: Math.floor((i + 1) / 2),
            });
            broadcast({ type: 'session_update', sessionId: session.id });
            broadcast({ type: 'seller_update', sessionId: session.id });

            // Wait between logs
            await new Promise(resolve => setTimeout(resolve, 1000));
          }

          // Mark as completed
          await memoryStorage.updateSession(session.id, {
            status: "completed",
            completedAt: new Date(),
            totalSellers: 150,
            processedSellers: 150,
            qualifiedSellers: 75,
          });
          
          broadcast({ type: 'session_update', sessionId: session.id });
          
          // Send completion notification
          broadcast({ 
            type: 'completion', 
            sessionId: session.id,
            summary: {
              totalSellers: 150,
              processedSellers: 150,
              qualifiedSellers: 75,
            }
          });

        } catch (error: any) {
          await memoryStorage.updateSession(session.id, {
            status: "error",
            errorMessage: error.message,
            completedAt: new Date(),
          });
          await memoryStorage.createLog({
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
      if (!activeSessionId) {
        return res.status(400).json({ message: "No active scraping session" });
      }

      await memoryStorage.updateSession(activeSessionId, {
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
      const sessions = await memoryStorage.getAllSessions();
      res.json(sessions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/session/:id - Get session data
  app.get("/api/session/:id", async (req, res) => {
    try {
      const session = await memoryStorage.getSession(req.params.id);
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
      const sellers = await memoryStorage.getSellersBySession(req.params.sessionId);
      res.json(sellers);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // GET /api/logs/:sessionId - Get logs by session
  app.get("/api/logs/:sessionId", async (req, res) => {
    try {
      const logs = await memoryStorage.getLogsBySession(req.params.sessionId);
      res.json(logs);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  return httpServer;
}
