// Reference: javascript_database blueprint - DatabaseStorage implementation
import { 
  scrapingConfigs, 
  sellers, 
  scrapingSessions, 
  scrapingLogs,
  type ScrapingConfig,
  type Seller,
  type ScrapingSession,
  type ScrapingLog,
  type InsertScrapingConfig,
  type InsertSeller,
  type InsertScrapingSession,
  type InsertScrapingLog,
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, and } from "drizzle-orm";

export interface IStorage {
  // Config
  getLatestConfig(): Promise<ScrapingConfig | undefined>;
  createOrUpdateConfig(config: InsertScrapingConfig): Promise<ScrapingConfig>;
  updateConfig(id: string, data: Partial<ScrapingConfig>): Promise<ScrapingConfig>;
  
  // Sellers
  createSeller(seller: InsertSeller): Promise<Seller>;
  getSellersBySession(sessionId: string): Promise<Seller[]>;
  updateSeller(id: string, data: Partial<Seller>): Promise<Seller>;
  checkSellerExists(sessionId: string, wbId: string): Promise<boolean>;
  
  // Sessions
  createSession(session: InsertScrapingSession): Promise<ScrapingSession>;
  getSession(id: string): Promise<ScrapingSession | undefined>;
  getAllSessions(): Promise<ScrapingSession[]>;
  updateSession(id: string, data: Partial<ScrapingSession>): Promise<ScrapingSession>;
  
  // Logs
  createLog(log: InsertScrapingLog): Promise<ScrapingLog>;
  getLogsBySession(sessionId: string): Promise<ScrapingLog[]>;
}

export class DatabaseStorage implements IStorage {
  // Config
  async getLatestConfig(): Promise<ScrapingConfig | undefined> {
    const [config] = await db
      .select()
      .from(scrapingConfigs)
      .orderBy(desc(scrapingConfigs.createdAt))
      .limit(1);
    return config || undefined;
  }

  async createOrUpdateConfig(config: InsertScrapingConfig): Promise<ScrapingConfig> {
    const [newConfig] = await db
      .insert(scrapingConfigs)
      .values(config)
      .returning();
    return newConfig;
  }

  async updateConfig(id: string, data: Partial<ScrapingConfig>): Promise<ScrapingConfig> {
    const [updated] = await db
      .update(scrapingConfigs)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(scrapingConfigs.id, id))
      .returning();
    return updated;
  }

  // Sellers
  async createSeller(seller: InsertSeller): Promise<Seller> {
    // Generate wb_link if wbId is provided
    const wbLink = seller.wbId ? `https://www.wildberries.ru/seller/${seller.wbId}` : null;
    
    const [newSeller] = await db
      .insert(sellers)
      .values({ ...seller, wbLink })
      .returning();
    return newSeller;
  }

  async getSellersBySession(sessionId: string): Promise<Seller[]> {
    return await db
      .select()
      .from(sellers)
      .where(eq(sellers.sessionId, sessionId))
      .orderBy(desc(sellers.createdAt));
  }

  async updateSeller(id: string, data: Partial<Seller>): Promise<Seller> {
    const [updated] = await db
      .update(sellers)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(sellers.id, id))
      .returning();
    return updated;
  }

  async checkSellerExists(sessionId: string, wbId: string): Promise<boolean> {
    const [existing] = await db
      .select()
      .from(sellers)
      .where(and(
        eq(sellers.sessionId, sessionId),
        eq(sellers.wbId, wbId)
      ))
      .limit(1);
    return !!existing;
  }

  // Sessions
  async createSession(session: InsertScrapingSession): Promise<ScrapingSession> {
    const [newSession] = await db
      .insert(scrapingSessions)
      .values(session)
      .returning();
    return newSession;
  }

  async getSession(id: string): Promise<ScrapingSession | undefined> {
    const [session] = await db
      .select()
      .from(scrapingSessions)
      .where(eq(scrapingSessions.id, id));
    return session || undefined;
  }

  async getAllSessions(): Promise<ScrapingSession[]> {
    return await db
      .select()
      .from(scrapingSessions)
      .orderBy(desc(scrapingSessions.startedAt))
      .limit(50);
  }

  async updateSession(id: string, data: Partial<ScrapingSession>): Promise<ScrapingSession> {
    const [updated] = await db
      .update(scrapingSessions)
      .set(data)
      .where(eq(scrapingSessions.id, id))
      .returning();
    return updated;
  }

  // Logs
  async createLog(log: InsertScrapingLog): Promise<ScrapingLog> {
    const [newLog] = await db
      .insert(scrapingLogs)
      .values(log)
      .returning();
    return newLog;
  }

  async getLogsBySession(sessionId: string): Promise<ScrapingLog[]> {
    return await db
      .select()
      .from(scrapingLogs)
      .where(eq(scrapingLogs.sessionId, sessionId))
      .orderBy(desc(scrapingLogs.timestamp))
      .limit(100);
  }
}

export const storage = new DatabaseStorage();
