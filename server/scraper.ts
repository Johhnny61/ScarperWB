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
      console.log('\n🚀 ========== СТАРТ СКРАПИНГА ==========');
      console.log(`📋 Session ID: ${sessionId}`);
      console.log(`🔗 URL: ${config.searchUrl}`);
      console.log(`🌍 Страны: ${config.countries}`);
      console.log(`📊 Мин. продаж/месяц: ${config.minSalesPerMonth}`);
      console.log('=====================================\n');

      onLog("info", "Запуск браузера Chromium...");
      console.log('🌐 Запуск Chromium браузера...');
      this.browser = await chromium.launch({ 
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
      });
      console.log('✅ Браузер запущен успешно');
      
      const context = await this.browser.newContext();
      console.log('✅ Контекст браузера создан');
      
      const page = await context.newPage();
      console.log('✅ Новая страница открыта');

      onLog("info", `Переход на страницу: ${config.searchUrl}`);
      console.log(`\n🔗 Переход на страницу поиска Wildberries...`);
      await page.goto(config.searchUrl, { waitUntil: "networkidle" });
      console.log('✅ Страница загружена');

      // Wait for page to load
      console.log('⏳ Ожидание загрузки элементов (2 сек)...');
      await page.waitForTimeout(2000);
      console.log('✅ Страница готова к работе');

      onLog("info", "Открытие фильтров...");
      console.log('\n📋 Открытие панели фильтров...');
      // Click "Все фильтры" button
      const filterButton = page.locator('button.dropdown-filter__btn--all').first();
      if (await filterButton.isVisible()) {
        console.log('🖱️  Клик по кнопке "Все фильтры"');
        await filterButton.click();
        await page.waitForTimeout(1000);
        console.log('✅ Панель фильтров открыта');
      } else {
        console.log('⚠️  Кнопка "Все фильтры" не найдена');
      }

      // Apply country filters
      onLog("info", `Применение фильтров по странам: ${config.countries}`);
      const countries = config.countries.split(',').map(c => c.trim());
      console.log(`\n🌍 Применение фильтров по странам (${countries.length} стран):`);
      
      for (const country of countries) {
        try {
          console.log(`  🔍 Поиск страны: "${country}"...`);
          const countryCheckbox = page.locator(`text="${country}"`).first();
          if (await countryCheckbox.isVisible({ timeout: 3000 })) {
            console.log(`  ✅ Страна найдена, выбираем...`);
            await countryCheckbox.click();
            await page.waitForTimeout(500);
            console.log(`  ✅ "${country}" выбрана`);
          } else {
            console.log(`  ⚠️  Страна "${country}" не найдена`);
          }
        } catch (e) {
          onLog("warning", `Страна "${country}" не найдена в фильтрах`);
          console.log(`  ❌ Ошибка при выборе "${country}": ${e}`);
        }
      }

      // Click "Показать" button
      onLog("info", "Применение фильтров...");
      console.log('\n🎯 Применение выбранных фильтров...');
      const showButton = page.locator('button.filters-desktop__btn-main').first();
      if (await showButton.isVisible()) {
        console.log('🖱️  Клик по кнопке "Показать"');
        await showButton.click();
        await page.waitForTimeout(3000);
        console.log('✅ Фильтры применены, страница обновляется...');
      } else {
        console.log('⚠️  Кнопка "Показать" не найдена');
      }

      // Re-open filters to get sellers list
      onLog("info", "Получение списка продавцов...");
      console.log('\n👥 Получение списка продавцов...');
      if (await filterButton.isVisible()) {
        console.log('🖱️  Повторное открытие фильтров...');
        await filterButton.click();
        await page.waitForTimeout(1000);
        console.log('✅ Фильтры открыты');
      }

      // Scroll to seller filter section
      console.log('🔍 Поиск секции "Продавец"...');
      const sellerSection = page.locator('h3:has-text("Продавец")').first();
      if (await sellerSection.isVisible()) {
        console.log('📜 Прокрутка к секции продавцов...');
        await sellerSection.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        console.log('✅ Секция видна');
      }

      // Expand seller section
      console.log('📂 Раскрытие списка продавцов...');
      const expandButton = page.locator('button.filter-item__collapse').filter({ has: page.locator('h3:has-text("Продавец")') });
      if (await expandButton.isVisible()) {
        console.log('🖱️  Клик для раскрытия списка...');
        await expandButton.click();
        await page.waitForTimeout(500);
        console.log('✅ Список раскрыт');
      }

      // Get all seller names from checkboxes
      console.log('📋 Извлечение имен продавцов...');
      const sellerCheckboxes = page.locator('label.checkbox-with-text__content span');
      const sellerNames: string[] = [];
      const count = await sellerCheckboxes.count();
      console.log(`📊 Найдено элементов: ${count}, обрабатываем до 50...`);
      
      for (let i = 0; i < Math.min(count, 50); i++) {
        const name = await sellerCheckboxes.nth(i).textContent();
        if (name) {
          sellerNames.push(name.trim());
          console.log(`  ${i + 1}. ${name.trim()}`);
        }
      }

      onLog("success", `Найдено продавцов: ${sellerNames.length}`);
      console.log(`\n✅ Всего продавцов для обработки: ${sellerNames.length}`);
      console.log('=====================================\n');
      onProgress({ totalSellers: sellerNames.length, processedSellers: 0, qualifiedSellers: 0 });

      // Process each seller
      let processedCount = 0;
      let qualifiedCount = 0;

      for (const sellerName of sellerNames) {
        if (this.shouldStop) {
          onLog("warning", "Скрапинг остановлен пользователем");
          console.log('\n⛔ ОСТАНОВКА: Скрапинг остановлен пользователем');
          break;
        }

        try {
          console.log(`\n${'='.repeat(60)}`);
          console.log(`🔄 Продавец ${processedCount + 1}/${sellerNames.length}: ${sellerName}`);
          console.log('='.repeat(60));
          
          onLog("info", `Обработка продавца: ${sellerName}`);
          
          // Get wb_id from API
          console.log('🔍 Получение WB ID через API...');
          const wbId = await this.getSellerWbId(page, sellerName);
          if (!wbId) {
            onLog("warning", `WB ID не найден для: ${sellerName}`);
            console.log(`❌ WB ID не найден для "${sellerName}" - пропускаем`);
            processedCount++;
            onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
            continue;
          }
          console.log(`✅ WB ID получен: ${wbId}`);
          onLog("info", `Получен WB ID: ${wbId}`);

          // Check for duplicate
          console.log('🔍 Проверка дубликатов...');
          const isDuplicate = await storage.sellerExistsInSession(sessionId, wbId);
          if (isDuplicate) {
            console.log(`⚠️  Продавец с WB ID ${wbId} уже существует в этой сессии - пропускаем`);
            onLog("warning", `Дубликат: ${sellerName} (WB ID: ${wbId}) - пропуск`);
            processedCount++;
            onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
            continue;
          }
          console.log('✅ Дубликат не найден, продолжаем...');

          // Navigate to seller page
          console.log(`🔗 Переход на страницу продавца: https://www.wildberries.ru/seller/${wbId}`);
          await page.goto(`https://www.wildberries.ru/seller/${wbId}`, { waitUntil: "domcontentloaded" });
          await page.waitForTimeout(2000);
          console.log('✅ Страница продавца загружена');

          // Extract seller statistics
          console.log('📊 Извлечение статистики...');
          const totalSales = await this.extractTotalSales(page);
          console.log(`  📈 Всего продаж: ${totalSales || 'не найдено'}`);
          
          const monthsOnPlatform = await this.extractMonthsOnPlatform(page);
          console.log(`  📅 Месяцев на платформе: ${monthsOnPlatform || 'не найдено'}`);

          if (!totalSales || !monthsOnPlatform) {
            onLog("warning", `Статистика не найдена для: ${sellerName}`);
            console.log(`⚠️  Недостаточно данных для "${sellerName}" - пропускаем`);
            processedCount++;
            onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
            continue;
          }

          const salesPerMonth = Math.round(totalSales / monthsOnPlatform);
          onLog("info", `${sellerName}: ${salesPerMonth} продаж/месяц (порог: ${config.minSalesPerMonth})`);
          console.log(`  💰 Продаж/месяц: ${salesPerMonth}`);
          console.log(`  🎯 Порог: ${config.minSalesPerMonth}`);

          // Check if meets threshold
          const meetsThreshold = salesPerMonth >= config.minSalesPerMonth;
          console.log(`  ${meetsThreshold ? '✅ Проходит порог' : '❌ НЕ проходит порог'}`);

          // Extract INN if qualified
          let inn = null;
          if (meetsThreshold) {
            console.log('🔍 Извлечение ИНН...');
            onLog("info", `Извлечение ИНН для ${sellerName}...`);
            inn = await this.extractINN(page);
            if (inn) {
              qualifiedCount++;
              onLog("success", `✓ ${sellerName} квалифицирован (ИНН: ${inn})`);
              console.log(`  ✅ ИНН найден: ${inn}`);
              console.log(`  🎉 КВАЛИФИЦИРОВАН! (${qualifiedCount} всего)`);
            } else {
              onLog("warning", `ИНН не найден для ${sellerName}`);
              console.log(`  ⚠️  ИНН не найден`);
            }
          } else {
            onLog("info", `${sellerName} не прошел порог (${salesPerMonth} < ${config.minSalesPerMonth})`);
          }

          // Save seller to database
          console.log('💾 Сохранение в базу данных...');
          const wbLink = `https://www.wildberries.ru/seller/${wbId}`;
          await storage.createSeller({
            sessionId,
            wbName: sellerName,
            wbId,
            wbLink,
            inn,
            totalSales,
            monthsOnPlatform,
            salesPerMonth,
            meetsThreshold,
          });
          console.log('✅ Данные сохранены');

          processedCount++;
          onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });

          // Small delay between requests
          console.log('⏳ Пауза 1 сек перед следующим продавцом...');
          await page.waitForTimeout(1000);

        } catch (error) {
          onLog("error", `Ошибка при обработке ${sellerName}: ${error}`);
          console.log(`\n❌ ОШИБКА при обработке "${sellerName}":`);
          console.log(`   ${error}`);
          processedCount++;
          onProgress({ totalSellers: sellerNames.length, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
        }
      }

      console.log(`\n${'='.repeat(60)}`);
      onLog("success", `Скрапинг завершен. Обработано: ${processedCount}, Квалифицировано: ${qualifiedCount}`);
      console.log('✅ ========== СКРАПИНГ ЗАВЕРШЕН ==========');
      console.log(`📊 Обработано продавцов: ${processedCount}`);
      console.log(`✅ Квалифицировано: ${qualifiedCount}`);
      console.log(`❌ Не прошли: ${processedCount - qualifiedCount}`);
      console.log('=' .repeat(60));
      
    } catch (error: any) {
      onLog("error", `Критическая ошибка: ${error.message || error}`);
      console.log('\n❌ ========== КРИТИЧЕСКАЯ ОШИБКА ==========');
      console.log(`💥 ${error.message || error}`);
      console.log(`📍 Stack: ${error.stack}`);
      console.log('=' .repeat(60));
      throw error;
    } finally {
      console.log('\n🔄 Закрытие браузера...');
      if (this.browser) {
        await this.browser.close();
        this.browser = null;
        console.log('✅ Браузер закрыт');
      }
      console.log('👋 Завершение работы скрапера\n');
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
      const wbLink = `https://www.wildberries.ru/seller/${seller.wbId}`;
      await storage.createSeller({
        sessionId,
        wbName: seller.name,
        wbId: seller.wbId,
        wbLink,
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
