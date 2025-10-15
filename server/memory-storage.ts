// In-memory storage for testing WebSocket functionality
import { 
  type ScrapingConfig,
  type Seller,
  type ScrapingSession,
  type ScrapingLog,
  type InsertScrapingConfig,
  type InsertSeller,
  type InsertScrapingSession,
  type InsertScrapingLog,
} from "@shared/schema";

export class MemoryStorage {
  private configs: ScrapingConfig[] = [];
  private sellers: Seller[] = [];
  private sessions: ScrapingSession[] = [];
  private logs: ScrapingLog[] = [];
  private nextId = 1;

  private generateId(): string {
    return `mem-${this.nextId++}`;
  }

  // Config
  async getLatestConfig(): Promise<ScrapingConfig | undefined> {
    return this.configs[this.configs.length - 1] || undefined;
  }

  async createOrUpdateConfig(config: InsertScrapingConfig): Promise<ScrapingConfig> {
    const newConfig: ScrapingConfig = {
      id: this.generateId(),
      ...config,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.configs.push(newConfig);
    return newConfig;
  }

  async updateConfig(id: string, data: Partial<ScrapingConfig>): Promise<ScrapingConfig> {
    const index = this.configs.findIndex(c => c.id === id);
    if (index === -1) throw new Error('Config not found');
    
    this.configs[index] = { ...this.configs[index], ...data, updatedAt: new Date() };
    return this.configs[index];
  }

  // Sellers
  async createSeller(seller: InsertSeller): Promise<Seller> {
    const wbLink = seller.wbId ? `https://www.wildberries.ru/seller/${seller.wbId}` : null;
    
    const newSeller: Seller = {
      id: this.generateId(),
      ...seller,
      wbLink,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.sellers.push(newSeller);
    return newSeller;
  }

  async getSellersBySession(sessionId: string): Promise<Seller[]> {
    return this.sellers
      .filter(s => s.sessionId === sessionId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async updateSeller(id: string, data: Partial<Seller>): Promise<Seller> {
    const index = this.sellers.findIndex(s => s.id === id);
    if (index === -1) throw new Error('Seller not found');
    
    this.sellers[index] = { ...this.sellers[index], ...data, updatedAt: new Date() };
    return this.sellers[index];
  }

  async checkSellerExists(sessionId: string, wbId: string): Promise<boolean> {
    return this.sellers.some(s => s.sessionId === sessionId && s.wbId === wbId);
  }

  // Sessions
  async createSession(session: InsertScrapingSession): Promise<ScrapingSession> {
    const newSession: ScrapingSession = {
      id: this.generateId(),
      ...session,
      createdAt: new Date(),
    };
    this.sessions.push(newSession);
    return newSession;
  }

  async getSession(id: string): Promise<ScrapingSession | undefined> {
    return this.sessions.find(s => s.id === id);
  }

  async getAllSessions(): Promise<ScrapingSession[]> {
    return this.sessions
      .sort((a, b) => (b.startedAt?.getTime() || 0) - (a.startedAt?.getTime() || 0))
      .slice(0, 50);
  }

  async updateSession(id: string, data: Partial<ScrapingSession>): Promise<ScrapingSession> {
    const index = this.sessions.findIndex(s => s.id === id);
    if (index === -1) throw new Error('Session not found');
    
    this.sessions[index] = { ...this.sessions[index], ...data };
    return this.sessions[index];
  }

  // Logs
  async createLog(log: InsertScrapingLog): Promise<ScrapingLog> {
    const newLog: ScrapingLog = {
      id: this.generateId(),
      ...log,
    };
    this.logs.push(newLog);
    return newLog;
  }

  async getLogsBySession(sessionId: string): Promise<ScrapingLog[]> {
    return this.logs
      .filter(l => l.sessionId === sessionId)
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, 100);
  }
}

export const memoryStorage = new MemoryStorage();
