import { chromium, Browser, Page } from "playwright";
import { storage } from "./storage";
import type { ScrapingConfig } from "@shared/schema";

interface ScraperOptions {
  sessionId: string;
  config: ScrapingConfig;
  onLog: (level: string, message: string) => void;
  onProgress: (data: { totalSellers: number; processedSellers: number; qualifiedSellers: number }) => void;
}

export class WildberriesScraper {
  private browser: Browser | null = null;
  private shouldStop = false;

  async start(options: ScraperOptions) {
    const { sessionId, config, onLog, onProgress } = options;

    try {
      onLog("info", "Запуск браузера...");
      this.browser = await chromium.launch({ headless: true });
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

      // Get all sellers from the list
      const sellersContainer = page.locator('.filter__item-list, .filters-desktop__item--fsupplier .filter ul').first();
      
      // Scroll to load all sellers
      let previousHeight = 0;
      let currentHeight = await sellersContainer.evaluate(el => el.scrollHeight);
      
      while (previousHeight !== currentHeight && !this.shouldStop) {
        await sellersContainer.evaluate(el => el.scrollTo(0, el.scrollHeight));
        await page.waitForTimeout(500);
        previousHeight = currentHeight;
        currentHeight = await sellersContainer.evaluate(el => el.scrollHeight);
      }

      // Extract seller names
      const sellerElements = await page.locator('.filter__item-list label, .filters-desktop__item--fsupplier .filter ul label').all();
      const sellerNames: string[] = [];
      
      for (const element of sellerElements) {
        const text = await element.textContent();
        if (text) {
          sellerNames.push(text.trim());
        }
      }

      onLog("success", `Найдено продавцов: ${sellerNames.length}`);
      
      // Update session
      await storage.updateSession(sessionId, {
        totalSellers: sellerNames.length,
      });

      onProgress({
        totalSellers: sellerNames.length,
        processedSellers: 0,
        qualifiedSellers: 0,
      });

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

          // Search for seller in the filter
          const searchInput = page.locator('.j-search-filter').first();
          await searchInput.clear();
          await searchInput.fill(sellerName);
          await page.waitForTimeout(1000);

          // Setup request interception to capture fsupplier (use once to avoid listener leak)
          let wbId: string | null = null;
          
          const requestHandler = (request: any) => {
            const url = request.url();
            if (url.includes('fsupplier=')) {
              const match = url.match(/fsupplier=(\d+)/);
              if (match) {
                wbId = match[1];
              }
            }
          };
          
          page.on('request', requestHandler);

          // Click on the seller checkbox
          const sellerCheckbox = page.locator(`label:has-text("${sellerName}")`).first();
          if (await sellerCheckbox.isVisible({ timeout: 3000 })) {
            await sellerCheckbox.click();
            await page.waitForTimeout(1500); // Wait for API request
          }

          if (!wbId) {
            onLog("warning", `Не удалось получить wb_id для ${sellerName}`);
            
            // Remove listener to prevent leak
            page.off('request', requestHandler);
            
            // Create seller without ID
            await storage.createSeller({
              wbName: sellerName,
              wbId: "unknown",
              sessionId,
            });
            processedCount++;
            
            // Update progress metrics
            onProgress({
              totalSellers: sellerNames.length,
              processedSellers: processedCount,
              qualifiedSellers: qualifiedCount,
            });
            continue;
          }

          onLog("success", `Получен wb_id: ${wbId} для ${sellerName}`);

          // Save seller to database (with error handling for duplicates)
          let seller;
          try {
            seller = await storage.createSeller({
              wbName: sellerName,
              wbId: wbId,
              sessionId,
            });
          } catch (error: any) {
            onLog("warning", `Ошибка при сохранении продавца ${sellerName}: ${error.message}`);
            processedCount++;
            
            // Update progress metrics
            onProgress({
              totalSellers: sellerNames.length,
              processedSellers: processedCount,
              qualifiedSellers: qualifiedCount,
            });
            
            // Remove listener to prevent leak
            page.off('request', requestHandler);
            continue;
          }

          // Open seller page in new tab
          const sellerPage = await context.newPage();
          const sellerUrl = `https://www.wildberries.ru/seller/${wbId}`;
          
          onLog("info", `Переход на страницу продавца: ${sellerUrl}`);
          await sellerPage.goto(sellerUrl, { waitUntil: "networkidle", timeout: 30000 });
          await sellerPage.waitForTimeout(2000);

          // Extract sales data
          const salesText = await sellerPage.locator('.seller-details__parameter-value--delivered').first().textContent();
          const timeText = await sellerPage.locator('.seller-details__parameter-value--time').first().textContent();

          const totalSales = salesText ? parseInt(salesText.replace(/\s/g, '')) : 0;
          const monthsOnPlatform = this.parseTimeToMonths(timeText || '');

          const salesPerMonth = monthsOnPlatform > 0 ? Math.round(totalSales / monthsOnPlatform) : 0;
          const meetsThreshold = salesPerMonth >= config.minSalesPerMonth;

          onLog("info", `Статистика: ${totalSales} продаж за ${monthsOnPlatform} мес = ${salesPerMonth} продаж/мес`);

          let inn: string | null = null;

          // Extract INN if meets threshold
          if (meetsThreshold) {
            onLog("info", `Продавец прошел порог (${config.minSalesPerMonth}), извлечение ИНН...`);
            
            try {
              // Click on info tooltip
              const infoIcon = sellerPage.locator('.seller-details__tip-info').first();
              if (await infoIcon.isVisible({ timeout: 3000 })) {
                await infoIcon.click();
                await sellerPage.waitForTimeout(1000);

                // Extract INN from tooltip
                const tooltipInn = await sellerPage.locator('.tooltip-supplier .tooltip__row:has-text("ИНН") .tooltip__value').first().textContent();
                inn = tooltipInn?.trim() || null;
                
                if (inn) {
                  onLog("success", `Получен ИНН: ${inn}`);
                } else {
                  onLog("warning", "ИНН не найден в tooltip");
                }
              }
            } catch (e) {
              onLog("warning", "Не удалось извлечь ИНН");
            }

            qualifiedCount++;
          } else {
            onLog("info", `Продавец не прошел порог (${salesPerMonth} < ${config.minSalesPerMonth})`);
          }

          // Update seller in database
          await storage.updateSeller(seller.id, {
            totalSales,
            monthsOnPlatform,
            salesPerMonth,
            meetsThreshold,
            inn,
          });

          await sellerPage.close();
          processedCount++;

          onProgress({
            totalSellers: sellerNames.length,
            processedSellers: processedCount,
            qualifiedSellers: qualifiedCount,
          });

          // Remove listener to prevent leak
          page.off('request', requestHandler);
          
          // Uncheck the seller
          if (await sellerCheckbox.isVisible()) {
            await sellerCheckbox.click();
            await page.waitForTimeout(500);
          }

        } catch (error) {
          onLog("error", `Ошибка при обработке ${sellerName}: ${error}`);
          
          // Remove listener to prevent leak (in case it wasn't removed yet)
          try {
            page.off('request', requestHandler);
          } catch (e) {
            // Ignore if requestHandler is not defined
          }
          
          processedCount++;
          
          // Update progress metrics even on error
          onProgress({
            totalSellers: sellerNames.length,
            processedSellers: processedCount,
            qualifiedSellers: qualifiedCount,
          });
        }
      }

      onLog("success", `Скрапинг завершен. Обработано: ${processedCount}, Квалифицировано: ${qualifiedCount}`);

      await this.cleanup();

    } catch (error) {
      onLog("error", `Критическая ошибка: ${error}`);
      await this.cleanup();
      throw error;
    }
  }

  async stop() {
    this.shouldStop = true;
    await this.cleanup();
  }

  private async cleanup() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  private parseTimeToMonths(timeText: string): number {
    const yearMatch = timeText.match(/(\d+)\s*(?:год|года|лет)/);
    const monthMatch = timeText.match(/(\d+)\s*мес/);

    const years = yearMatch ? parseInt(yearMatch[1]) : 0;
    const months = monthMatch ? parseInt(monthMatch[1]) : 0;

    return years * 12 + months;
  }
}
