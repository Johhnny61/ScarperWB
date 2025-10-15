import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Scraping configuration
export const scrapingConfigs = pgTable("scraping_configs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  searchUrl: text("search_url").notNull(),
  countries: text("countries").notNull(), // comma-separated
  minSalesPerMonth: integer("min_sales_per_month").notNull().default(500),
  schedulerEnabled: boolean("scheduler_enabled").default(false),
  scheduleIntervalHours: integer("schedule_interval_hours").default(24), // Run every N hours
  lastScheduledRun: timestamp("last_scheduled_run"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Sellers data
export const sellers = pgTable("sellers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  wbName: text("wb_name").notNull(),
  wbId: text("wb_id").notNull().unique(), // Unique constraint to prevent duplicates
  wbLink: text("wb_link"), // Generated link to seller page
  inn: text("inn"),
  firmName: text("firm_name"), // Company name
  firmAddress: text("firm_address"), // Company address
  totalSales: integer("total_sales"),
  monthsOnPlatform: integer("months_on_platform"),
  salesPerMonth: integer("sales_per_month"),
  meetsThreshold: boolean("meets_threshold").default(false),
  sessionId: varchar("session_id"),
  // Contacts enrichment
  contactPhones: text("contact_phones"), // comma-separated phones
  contactEmails: text("contact_emails"), // comma-separated emails
  contactsFoundAt: timestamp("contacts_found_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Scraping sessions
export const scrapingSessions = pgTable("scraping_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  status: text("status").notNull().default("idle"), // idle, running, completed, error
  configId: varchar("config_id").references(() => scrapingConfigs.id),
  totalSellers: integer("total_sellers").default(0),
  processedSellers: integer("processed_sellers").default(0),
  qualifiedSellers: integer("qualified_sellers").default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Scraping logs
export const scrapingLogs = pgTable("scraping_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  sessionId: varchar("session_id").references(() => scrapingSessions.id),
  level: text("level").notNull(), // info, success, warning, error
  message: text("message").notNull(),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});

// Insert schemas
export const insertScrapingConfigSchema = createInsertSchema(scrapingConfigs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertSellerSchema = createInsertSchema(sellers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertScrapingSessionSchema = createInsertSchema(scrapingSessions).omit({
  id: true,
  createdAt: true,
});

export const insertScrapingLogSchema = createInsertSchema(scrapingLogs).omit({
  id: true,
});

// Types
export type InsertScrapingConfig = z.infer<typeof insertScrapingConfigSchema>;
export type ScrapingConfig = typeof scrapingConfigs.$inferSelect;

export type InsertSeller = z.infer<typeof insertSellerSchema>;
export type Seller = typeof sellers.$inferSelect;

export type InsertScrapingSession = z.infer<typeof insertScrapingSessionSchema>;
export type ScrapingSession = typeof scrapingSessions.$inferSelect;

export type InsertScrapingLog = z.infer<typeof insertScrapingLogSchema>;
export type ScrapingLog = typeof scrapingLogs.$inferSelect;
