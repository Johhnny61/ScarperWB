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
  import { eq, desc, and, sql, inArray } from "drizzle-orm"; 
  
  export interface IStorage {
    // Config
    getLatestConfig(): Promise<ScrapingConfig | undefined>;
    getAllConfigs(): Promise<ScrapingConfig[]>;
    createOrUpdateConfig(config: InsertScrapingConfig): Promise<ScrapingConfig>;
    updateConfig(id: string, data: Partial<ScrapingConfig>): Promise<ScrapingConfig>;
    
    // Sellers
    createSeller(seller: InsertSeller): Promise<Seller | null>;
    getSellersBySession(sessionId: string): Promise<Seller[]>;
    getSellerWbIdsBySession(sessionId: string): Promise<string[]>;
    getSellerWbIdsByConfig(configId: string): Promise<string[]>;
    getProcessedCountByConfig(configId: string): Promise<number>;
    updateSeller(id: string, data: Partial<Seller>): Promise<Seller>;
    updateSellerByWbId(wbId: string, data: Partial<Seller>): Promise<Seller | undefined>;
    checkSellerExists(sessionId: string, wbId: string): Promise<boolean>;
    checkSellerExistsGlobal(wbId: string): Promise<boolean>;
    
    // ⭐️ ОПТИМИЗАЦИЯ: Новый метод для быстрой отдачи данных на UI
    getSellersBySessionPaginated(sessionId: string, limit: number, offset: number): Promise<Seller[]>; 
    
    // Методы скрапера
    getUnqualifiedSellersCountByConfigId(configId: string): Promise<number>;
    clearSellersForConfig(configId: string): Promise<void>;
    bulkCreateInitialSellers(sellersList: InsertSeller[]): Promise<void>;
    getUnqualifiedSellers(configId: string): Promise<Seller[]>;
    updateSellerQualification(configId: string, wbId: string, data: Partial<Seller>): Promise<void>;
    
    // Sessions
    createSession(session: InsertScrapingSession): Promise<ScrapingSession>;
    getSession(id: string): Promise<ScrapingSession | undefined>;
    getAllSessions(): Promise<ScrapingSession[]>;
    getLastSessionByConfig(configId: string): Promise<ScrapingSession | undefined>;
    updateSession(id: string, data: Partial<ScrapingSession>): Promise<ScrapingSession>;
    
    // Logs
    createLog(log: InsertScrapingLog): Promise<ScrapingLog>;
    getLogsBySession(sessionId: string): Promise<ScrapingLog[]>;
  }
  
  export class DatabaseStorage implements IStorage {
    // Config (без изменений)
    async getLatestConfig(): Promise<ScrapingConfig | undefined> {
      const [config] = await db
        .select()
        .from(scrapingConfigs)
        .orderBy(desc(scrapingConfigs.createdAt))
        .limit(1);
      return config || undefined;
    }
  
    async getAllConfigs(): Promise<ScrapingConfig[]> {
      return await db
        .select()
        .from(scrapingConfigs)
        .orderBy(desc(scrapingConfigs.createdAt))
        .limit(50);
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
  
    // Sellers (без изменений, кроме нового метода)
    async createSeller(seller: InsertSeller): Promise<Seller | null> {
      try {
        const wbLink = seller.wbId ? `https://www.wildberries.ru/seller/${seller.wbId}` : null;
        
        const [newSeller] = await db
          .insert(sellers)
          .values({ ...seller, wbLink })
          .returning();
        return newSeller;
      } catch (error: any) {
        if (error.code === '23505' && error.constraint === 'sellers_wb_id_unique') {
          console.log(`Продавец с wbId ${seller.wbId} уже существует в базе данных`);
          return null; 
        }
        throw error;
      }
    }
  
    async getSellersBySession(sessionId: string): Promise<Seller[]> {
      return await db
        .select()
        .from(sellers)
        .where(eq(sellers.sessionId, sessionId))
        .orderBy(desc(sellers.createdAt));
    }
  
    // ⭐️ НОВЫЙ МЕТОД ДЛЯ ОПТИМИЗАЦИИ (пагинация)
    async getSellersBySessionPaginated(sessionId: string, limit: number = 50, offset: number = 0): Promise<Seller[]> {
      return await db
        .select()
        .from(sellers)
        .where(eq(sellers.sessionId, sessionId))
        .orderBy(desc(sellers.createdAt))
        .limit(limit) // Возвращаем только "limit" записей
        .offset(offset); // Начинаем со "offset" записи
    }
    
    async getSellerWbIdsBySession(sessionId: string): Promise<string[]> {
      const rows = await db
        .select({ wbId: sellers.wbId })
        .from(sellers)
        .where(eq(sellers.sessionId, sessionId));
      return rows.map(r => r.wbId);
    }
  
    async getSellerWbIdsByConfig(configId: string): Promise<string[]> {
      const rows = await db
        .select({ wbId: sellers.wbId })
        .from(sellers)
        .leftJoin(scrapingSessions, eq(sellers.sessionId, scrapingSessions.id))
        .where(eq(scrapingSessions.configId, configId));
      return rows.map(r => r.wbId);
    }
  
    async getProcessedCountByConfig(configId: string): Promise<number> {
      const [row] = await db
        .select({ count: sql<number>`count(*)` })
        .from(sellers)
        .leftJoin(scrapingSessions, eq(sellers.sessionId, scrapingSessions.id))
        .where(eq(scrapingSessions.configId, configId));
      return (row?.count as unknown as number) ?? 0;
    }
  
    async updateSeller(id: string, data: Partial<Seller>): Promise<Seller> {
      const [updated] = await db
        .update(sellers)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(sellers.id, id))
        .returning();
      return updated;
    }
  
    async updateSellerByWbId(wbId: string, data: Partial<Seller>): Promise<Seller | undefined> {
      const [updated] = await db
        .update(sellers)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(sellers.wbId, wbId))
        .returning();
      return updated || undefined;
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
  
    async checkSellerExistsGlobal(wbId: string): Promise<boolean> {
      const [existing] = await db
        .select({ id: sellers.id })
        .from(sellers)
        .where(eq(sellers.wbId, wbId))
        .limit(1);
      return !!existing;
    }
    
    // Методы скрапера (без изменений)
  
    async getUnqualifiedSellersCountByConfigId(configId: string): Promise<number> {
      const [row] = await db
        .select({ count: sql<number>`count(*)` })
        .from(sellers)
        .leftJoin(scrapingSessions, eq(sellers.sessionId, scrapingSessions.id))
        .where(and(
          eq(scrapingSessions.configId, configId),
          eq(sellers.meetsThreshold, false) 
        ));
      return (row?.count as unknown as number) ?? 0;
    }
  
    async clearSellersForConfig(configId: string): Promise<void> {
      const sessionIds = await db
          .select({ id: scrapingSessions.id })
          .from(scrapingSessions)
          .where(eq(scrapingSessions.configId, configId));
  
      const ids = sessionIds.map(s => s.id);
  
      if (ids.length > 0) {
          await db.delete(sellers).where(inArray(sellers.sessionId, ids));
      }
    }
    
    async bulkCreateInitialSellers(sellersList: InsertSeller[]): Promise<void> {
      if (sellersList.length === 0) return;
  
      const valuesWithLinks = sellersList.map(seller => ({
          ...seller,
          wbLink: seller.wbId ? `https://www.wildberries.ru/seller/${seller.wbId}` : null,
      }));
      
      await db.insert(sellers).values(valuesWithLinks);
    }
  
    async getUnqualifiedSellers(configId: string): Promise<Seller[]> {
      const rows = await db
          .select({ seller: sellers }) 
          .from(sellers)
          .leftJoin(scrapingSessions, eq(sellers.sessionId, scrapingSessions.id))
          .where(and(
              eq(scrapingSessions.configId, configId),
              eq(sellers.meetsThreshold, false) 
          ))
          .limit(500); 
      
      return rows.map(row => row.seller);
    }
    
    async updateSellerQualification(configId: string, wbId: string, data: Partial<Seller>): Promise<void> {
      await db
          .update(sellers)
          .set({ ...data, updatedAt: new Date() })
          .where(and(
              eq(sellers.wbId, wbId),
              inArray(sellers.sessionId, db
                  .select({ id: scrapingSessions.id })
                  .from(scrapingSessions)
                  .where(eq(scrapingSessions.configId, configId))
              )
          ));
    }
  
    // Sessions (без изменений)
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
  
    async getLastSessionByConfig(configId: string): Promise<ScrapingSession | undefined> {
      const [session] = await db
        .select()
        .from(scrapingSessions)
        .where(eq(scrapingSessions.configId, configId))
        .orderBy(desc(scrapingSessions.startedAt))
        .limit(1);
      return session || undefined;
    }
  
    async updateSession(id: string, data: Partial<ScrapingSession>): Promise<ScrapingSession> {
      const [updated] = await db
        .update(scrapingSessions)
        .set(data)
        .where(eq(scrapingSessions.id, id))
        .returning();
      return updated;
    }
  
    // Logs (без изменений)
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