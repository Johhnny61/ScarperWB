import { chromium, Browser, Page } from "playwright";
import { storage } from "./storage";
import type { ScrapingConfig } from "@shared/schema";

interface ScraperOptions {
  sessionId: string;
  config: ScrapingConfig;
  onLog: (level: string, message: string) => void;
  onProgress: (data: { totalSellers: number; processedSellers: number; qualifiedSellers: number }) => void;
}

// Demo mode disabled - Playwright is now working!
const DEMO_MODE = false;

// Demo sellers data
const DEMO_SELLERS = [
  { name: "ООО Текстиль Плюс", wbId: "12345", inn: "7701234567", totalSales: 15000, monthsOnPlatform: 24 },
  { name: "ИП Модный Стиль", wbId: "23456", inn: "7702345678", totalSales: 8000, monthsOnPlatform: 12 },
  { name: "ООО Фэшн Групп", wbId: "34567", inn: "7703456789", totalSales: 25000, monthsOnPlatform: 36 },
  { name: "ООО Одежда Опт", wbId: "45678", inn: "7704567890", totalSales: 6000, monthsOnPlatform: 18 },
  { name: "ИП Трендовая Одежда", wbId: "56789", inn: "7705678901", totalSales: 12000, monthsOnPlatform: 15 },
  { name: "ООО Стиль Мастер", wbId: "67890", inn: "7706789012", totalSales: 20000, monthsOnPlatform: 30 },
  { name: "ИП Мода России", wbId: "78901", inn: "7707890123", totalSales: 4500, monthsOnPlatform: 10 },
  { name: "ООО Премиум Текстиль", wbId: "89012", inn: "7708901234", totalSales: 30000, monthsOnPlatform: 48 },
];

export class WildberriesScraper {
  private browser: Browser | null = null;
  private shouldStop = false;

  async start(options: ScraperOptions) {
    const { sessionId, config, onLog, onProgress } = options;

    if (DEMO_MODE) {
      return this.runDemoScraping(options);
    }

    try {
      onLog("info", "Запуск браузера...");
      this.browser = await chromium.launch({ 
        headless: false,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
      });
      const context = await this.browser.newContext();
      const page = await context.newPage();

      onLog("info", `Переход на страницу: ${config.searchUrl}`);
      await page.goto(config.searchUrl, { waitUntil: "networkidle" });

      // Wait for page to load
      await page.waitForTimeout(2000);

      onLog("info", "Открытие фильтров...");
      // Click "Все фильтры" button
      const filterButton = page.locator('button.dropdown-filter__btn--all').first();
      if (await filterButton.isVisible()) {
        await filterButton.click();
        await page.waitForTimeout(1000);
      }

      // Apply country filters
      onLog("info", `Применение фильтров по странам: ${config.countries}`);
      const countries = config.countries.split(',').map(c => c.trim());
      
      for (const country of countries) {
        try {
          const countryCheckbox = page.locator(`text="${country}"`).first();
          if (await countryCheckbox.isVisible({ timeout: 3000 })) {
            await countryCheckbox.click();
            await page.waitForTimeout(500);
          }
        } catch (e) {
          onLog("warning", `Страна "${country}" не найдена в фильтрах`);
        }
      }

      // Click "Показать" button
      onLog("info", "Применение фильтров...");
      const showButton = page.locator('button.filters-desktop__btn-main').first();
      if (await showButton.isVisible()) {
        await showButton.click();
        await page.waitForTimeout(3000);
      }

      // Re-open filters to get sellers list
      onLog("info", "Получение списка продавцов...");
      if (await filterButton.isVisible()) {
        await filterButton.click();
        await page.waitForTimeout(1000);
      }

      // Scroll to seller filter section
      const sellerSection = page.locator('h3:has-text("Продавец")').first();
      if (await sellerSection.isVisible()) {
        await sellerSection.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
      }

      // Expand seller section
      const expandButton = page.locator('button.filter-item__collapse').filter({ has: page.locator('h3:has-text("Продавец")') });
      if (await expandButton.isVisible()) {
        await expandButton.click();
        await page.waitForTimeout(500);
      }

      // Get all seller names from checkboxes
      const sellerCheckboxes = page.locator('label.checkbox-with-text__content span');
      const sellerNames: string[] = [];
      const count = await sellerCheckboxes.count();
      
      for (let i = 0; i < Math.min(count, 50); i++) {
        const name = await sellerCheckboxes.nth(i).textContent();
        if (name) {
          sellerNames.push(name.trim());
        }
      }

      onLog("success", `Найдено продавцов: ${sellerNames.length}`);
      onProgress({ totalSellers: sellerNames.length, processedSellers: 0, qualifiedSellers: 0 });

      // Process each seller
      let processedCount = 0;
      let qualifiedCount = 0;

      for (const sellerName of sellerNames) {
        if (this.shouldStop) {
          onLog("warning", "Скрапинг остановлен пользователем");
          break;
        }

        try {
          onLog("info", `Обработка продавца: ${sellerName}`);
          
          // Get wb_id from API
          const wbId = await this.getSellerWbId(page, sellerName);
          if (!wbId) {
            onLog("warning", `WB ID не найден для: ${sellerName}`);
            processedCount++;
            onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
            continue;
          }

          // Navigate to seller page
          await page.goto(`https://www.wildberries.ru/seller/${wbId}`, { waitUntil: "domcontentloaded" });
          await page.waitForTimeout(2000);

          // Extract seller statistics
          const totalSales = await this.extractTotalSales(page);
          const monthsOnPlatform = await this.extractMonthsOnPlatform(page);

          if (!totalSales || !monthsOnPlatform) {
            onLog("warning", `Статистика не найдена для: ${sellerName}`);
            processedCount++;
            onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
            continue;
          }

          const salesPerMonth = Math.round(totalSales / monthsOnPlatform);
          onLog("info", `${sellerName}: ${salesPerMonth} продаж/месяц`);

          // Check if meets threshold
          const meetsThreshold = salesPerMonth >= config.minSalesPerMonth;

          // Extract INN if qualified
          let inn = null;
          if (meetsThreshold) {
            inn = await this.extractINN(page);
            if (inn) {
              qualifiedCount++;
              onLog("success", `✓ ${sellerName} квалифицирован (ИНН: ${inn})`);
            }
          }

          // Save seller to database
          await storage.createSeller({
            sessionId,
            wbName: sellerName,
            wbId,
            inn,
            totalSales,
            monthsOnPlatform,
            salesPerMonth,
            meetsThreshold,
          });

          processedCount++;
          onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });

          // Small delay between requests
          await page.waitForTimeout(1000);

        } catch (error) {
          onLog("error", `Ошибка при обработке ${sellerName}: ${error}`);
          processedCount++;
          onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
        }
      }

      onLog("success", `Скрапинг завершен. Обработано: ${processedCount}, Квалифицировано: ${qualifiedCount}`);
      
    } catch (error: any) {
      onLog("error", `Критическая ошибка: ${error.message || error}`);
      throw error;
    } finally {
      if (this.browser) {
        await this.browser.close();
        this.browser = null;
      }
    }
  }

  // Demo scraping function
  private async runDemoScraping(options: ScraperOptions) {
    const { sessionId, config, onLog, onProgress } = options;

    onLog("info", "🎭 DEMO РЕЖИМ: Симуляция скрапинга...");
    await this.delay(500);

    onLog("info", `Переход на страницу: ${config.searchUrl}`);
    await this.delay(1000);

    onLog("info", `Применение фильтров по странам: ${config.countries}`);
    await this.delay(1500);

    const totalSellers = DEMO_SELLERS.length;
    onLog("success", `Найдено продавцов: ${totalSellers}`);
    onProgress({ totalSellers, processedSellers: 0, qualifiedSellers: 0 });

    let processedCount = 0;
    let qualifiedCount = 0;

    for (const seller of DEMO_SELLERS) {
      if (this.shouldStop) {
        onLog("warning", "Скрапинг остановлен пользователем");
        break;
      }

      await this.delay(800);
      onLog("info", `Обработка продавца: ${seller.name}`);
      
      const salesPerMonth = Math.round(seller.totalSales / seller.monthsOnPlatform);
      const meetsThreshold = salesPerMonth >= config.minSalesPerMonth;

      onLog("info", `${seller.name}: ${salesPerMonth} продаж/месяц`);

      if (meetsThreshold) {
        qualifiedCount++;
        onLog("success", `✓ ${seller.name} квалифицирован (ИНН: ${seller.inn})`);
      }

      // Save seller to database
      await storage.createSeller({
        sessionId,
        wbName: seller.name,
        wbId: seller.wbId,
        inn: meetsThreshold ? seller.inn : null,
        totalSales: seller.totalSales,
        monthsOnPlatform: seller.monthsOnPlatform,
        salesPerMonth,
        meetsThreshold,
      });

      processedCount++;
      onProgress({ totalSellers, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
    }

    await this.delay(500);
    onLog("success", `🎉 DEMO: Скрапинг завершен. Обработано: ${processedCount}, Квалифицировано: ${qualifiedCount}`);
  }

  private async getSellerWbId(page: Page, sellerName: string): Promise<string | null> {
    try {
      // Listen for API response with seller data
      const responsePromise = page.waitForResponse(
        response => response.url().includes('/search/catalog') && response.status() === 200,
        { timeout: 10000 }
      );

      // Search for seller
      const searchInput = page.locator('input[type="text"]').first();
      await searchInput.fill(sellerName);
      await page.waitForTimeout(1000);

      const response = await responsePromise;
      const data = await response.json();

      // Extract wb_id from response
      if (data?.products && data.products.length > 0) {
        const product = data.products[0];
        return product.supplierId || product.supplier_id || null;
      }

      return null;
    } catch (error) {
      return null;
    }
  }

  private async extractTotalSales(page: Page): Promise<number | null> {
    try {
      // Look for total sales element
      const salesElement = page.locator('[data-link="text{:product^productСтатистика}"]').first();
      const salesText = await salesElement.textContent({ timeout: 5000 });
      
      if (salesText) {
        const match = salesText.match(/(\d+(?:\s*\d+)*)/);
        if (match) {
          return parseInt(match[1].replace(/\s/g, ''));
        }
      }
      
      return null;
    } catch (error) {
      return null;
    }
  }

  private async extractMonthsOnPlatform(page: Page): Promise<number | null> {
    try {
      // Look for "На WB с" element
      const dateElement = page.locator('text=/На WB с/').first();
      const dateText = await dateElement.textContent({ timeout: 5000 });
      
      if (dateText) {
        const match = dateText.match(/(\d{4})/);
        if (match) {
          const year = parseInt(match[1]);
          const currentYear = new Date().getFullYear();
          const months = (currentYear - year) * 12;
          return Math.max(1, months);
        }
      }
      
      return null;
    } catch (error) {
      return null;
    }
  }

  private async extractINN(page: Page): Promise<string | null> {
    try {
      // Look for INN in seller information
      const innElement = page.locator('text=/ИНН/').first();
      if (await innElement.isVisible({ timeout: 3000 })) {
        const innText = await innElement.textContent();
        const match = innText?.match(/(\d{10,12})/);
        if (match) {
          return match[1];
        }
      }
      
      return null;
    } catch (error) {
      return null;
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  stop() {
    this.shouldStop = true;
  }
}
