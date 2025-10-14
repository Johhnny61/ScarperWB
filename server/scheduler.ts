import { storage } from "./storage";
import { WildberriesScraper } from "./scraper";

export class ScraperScheduler {
  private intervalId: NodeJS.Timeout | null = null;
  private activeScraper: WildberriesScraper | null = null;
  private activeSessionId: string | null = null;
  private wsClients: Set<any>;
  private broadcast: (data: any) => void;

  constructor(wsClients: Set<any>, broadcast: (data: any) => void) {
    this.wsClients = wsClients;
    this.broadcast = broadcast;
  }

  start() {
    // Check every minute if we need to run scheduled scraping
    this.intervalId = setInterval(() => {
      this.checkAndRunScheduled();
    }, 60000); // Check every minute

    console.log("Scheduler started");
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log("Scheduler stopped");
    }
  }

  private async checkAndRunScheduled() {
    try {
      // Get latest config
      const config = await storage.getLatestConfig();
      
      if (!config || !config.schedulerEnabled) {
        return; // Scheduler disabled
      }

      // Check if we're already running a scheduled job
      if (this.activeScraper) {
        return; // Already running scheduled scraping
      }

      // Check if there's any active session (manual or scheduled)
      const sessions = await storage.getAllSessions();
      const runningSession = sessions.find(s => s.status === "running");
      if (runningSession) {
        return; // Another session is already running
      }

      const now = new Date();
      const intervalMs = (config.scheduleIntervalHours || 24) * 60 * 60 * 1000;

      // Check if it's time to run
      if (config.lastScheduledRun) {
        const timeSinceLastRun = now.getTime() - new Date(config.lastScheduledRun).getTime();
        if (timeSinceLastRun < intervalMs) {
          return; // Not time yet
        }
      }

      // Time to run!
      console.log("Running scheduled scraping...");
      await this.runScheduledScraping(config);

    } catch (error) {
      console.error("Scheduler error:", error);
    }
  }

  private async runScheduledScraping(config: any) {
    try {
      // Update last run time
      await storage.updateConfig(config.id, {
        lastScheduledRun: new Date(),
      });

      // Create new session
      const session = await storage.createSession({
        status: "running",
        configId: config.id,
        startedAt: new Date(),
      });

      this.activeSessionId = session.id;
      this.activeScraper = new WildberriesScraper();

      // Start scraping in background
      (async () => {
        try {
          await this.activeScraper!.start({
            sessionId: session.id,
            config,
            onLog: async (level, message) => {
              const log = await storage.createLog({
                sessionId: session.id,
                level,
                message,
                timestamp: new Date(),
              });
              this.broadcast({ type: 'log', data: log });
            },
            onProgress: async (data) => {
              await storage.updateSession(session.id, {
                totalSellers: data.totalSellers,
                processedSellers: data.processedSellers,
                qualifiedSellers: data.qualifiedSellers,
              });
              this.broadcast({ type: 'session_update', sessionId: session.id });
              this.broadcast({ type: 'seller_update', sessionId: session.id });
            },
          });

          // Mark as completed
          await storage.updateSession(session.id, {
            status: "completed",
            completedAt: new Date(),
          });

          const finalSession = await storage.getSession(session.id);
          
          this.broadcast({ type: 'session_update', sessionId: session.id });

          if (finalSession) {
            this.broadcast({ 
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
            message: `Scheduled scraping failed: ${error.message}`,
            timestamp: new Date(),
          });
          this.broadcast({ type: 'session_update', sessionId: session.id });
        } finally {
          this.activeScraper = null;
          this.activeSessionId = null;
        }
      })();

    } catch (error) {
      console.error("Failed to start scheduled scraping:", error);
    }
  }

  isRunning(): boolean {
    return this.activeScraper !== null;
  }

  getCurrentSessionId(): string | null {
    return this.activeSessionId;
  }
}
