import { chromium, Browser, Page, Locator } from "playwright";
import { storage } from "./storage"; // Предполагается, что у вас есть этот модуль
import type { ScrapingConfig } from "@shared/schema"; // И этот тип

// Интерфейс для опций скрапера
interface ScraperOptions {
  sessionId: string;
  config: ScrapingConfig;
  onLog: (level: "info" | "success" | "warning" | "error", message: string) => void;
  onProgress: (data: { totalSellers: number; processedSellers: number; qualifiedSellers: number }) => void;
}

// Интерфейс для данных о продавце
interface SellerData {
  wbName: string;
  wbId: string;
  inn: string | null;
  firmName: string | null;
  firmAddress: string | null;
  totalSales: number | null;
  monthsOnPlatform: number | null;
  salesPerMonth: number | null;
  meetsThreshold: boolean;
}

const HEADLESS_MODE = false;

export class WildberriesScraper {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private shouldStop = false;

  async start(options: ScraperOptions) {
    const { config, onLog } = options;
    this.log(onLog, "info", "🚀 ========== СТАРТ СКРАПИНГА ==========");
    this.log(onLog, "info", `🔗 URL: ${config.searchUrl}`);
    this.log(onLog, "info", `🌍 Страны: ${config.countries}`);
    this.log(onLog, "info", `📊 Мин. продаж/месяц: ${config.minSalesPerMonth}`);

    try {
      await this.initializeBrowser(onLog);
      if (!this.page || !this.browser) throw new Error("Браузер не был инициализирован.");

      await this.applyFilters(this.page, config, onLog);
      
      const sellerNames = await this.getSellerNames(this.page, onLog);
      if (sellerNames.length === 0) {
        this.log(onLog, "warning", "Продавцы не найдены после применения фильтров.");
        return;
      }

      await this.processSellers(sellerNames, options);

    } catch (error: any) {
      this.log(onLog, "error", `❌ Критическая ошибка: ${error.message}`);
      throw error;
    } finally {
      await this.closeBrowser(onLog);
      this.log(onLog, "info", "👋 ========== СКРАПИНГ ЗАВЕРШЕН ==========");
    }
  }

  stop() {
    this.shouldStop = true;
  }

  private async initializeBrowser(onLog: ScraperOptions["onLog"]) {
    this.log(onLog, "info", "🌐 Запуск браузера...");
    this.browser = await chromium.launch({
      headless: HEADLESS_MODE,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    this.page = await this.browser.newPage();
    this.log(onLog, "success", "✅ Браузер и страница успешно созданы.");
  }

  private async applyFilters(page: Page, config: ScrapingConfig, onLog: ScraperOptions["onLog"]) {
    this.log(onLog, "info", `🔗 Переход на страницу: ${config.searchUrl}`);
    await page.goto(config.searchUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
    
    try {
        this.log(onLog, "info", "🍪 Попытка принять cookies...");
        const cookieButton = page.locator('button.cookies__btn', { hasText: 'Окей' });
        await cookieButton.waitFor({ state: 'visible', timeout: 7000 }); 
        await cookieButton.click();
        this.log(onLog, "success", "✅ Cookies приняты.");
    } catch (error) {
        this.log(onLog, "warning", "⚠️  Баннер cookies не найден или уже принят.");
    }

    this.log(onLog, "info", "📋 Открытие панели фильтров...");
    await page.locator('button.dropdown-filter__btn--all').first().click();
    await page.waitForSelector('.filters-desktop', { state: 'visible' });

    this.log(onLog, "info", "📜 Прокрутка к фильтру стран...");
    try {
        const countrySectionBlock = page.locator('div.filters-desktop__item:has-text("Страна производства")').first();
        await countrySectionBlock.waitFor({ state: 'visible', timeout: 5000 });
        await countrySectionBlock.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'smooth' }));
        this.log(onLog, "success", "✅ Прокрутка к странам выполнена.");
        await this.randomDelay(500, 800);
    } catch (error) {
        this.log(onLog, "error", "❌ Не удалось найти раздел 'Страна производства' для прокрутки.");
        throw new Error("Критическая ошибка: не найден фильтр по странам.");
    }
    
    this.log(onLog, "info", `🌍 Применение фильтров по странам: ${config.countries}`);
    const countries = config.countries.split(',').map(c => c.trim());
    for (const country of countries) {
      try {
        const countryCheckbox = page.locator('span.checkbox-with-text__text', { hasText: new RegExp(`^${country}$`, 'i') });
        await countryCheckbox.click({ timeout: 5000 });
        this.log(onLog, "info", `   - "${country}" выбрана.`);
        await this.randomDelay();
      } catch (e) {
        this.log(onLog, "warning", `   - Страна "${country}" не найдена.`);
      }
    }

    this.log(onLog, "info", "🎯 Применение фильтров...");
    const applyWithRetry = async () => {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await page.locator('button.filters-desktop__btn-main').first().click();
          // Ждём появления секции продавцов после применения
          await Promise.race([
            page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 5000 }),
            page.waitForSelector('.filters-desktop__item--fsupplier', { state: 'visible', timeout: 5000 })
          ]);
          this.log(onLog, "success", `✅ Фильтры применены (попытка ${attempt}).`);
          return;
        } catch (e) {
          this.log(onLog, "warning", `⚠️ Не удалось применить фильтры (попытка ${attempt}). Повтор...`);
          await this.randomDelay(1000, 1500);
        }
      }
      throw new Error('Не удалось применить фильтры после нескольких попыток');
    };
    await applyWithRetry();
    this.log(onLog, "info", "⏳ Дополнительная задержка для прогрузки контента...");
    await this.randomDelay(1500, 2000);
  }
  
  private async getSellerNames(page: Page, onLog: ScraperOptions["onLog"]): Promise<string[]> {
    this.log(onLog, "info", "👥 Получение списка продавцов...");
    await page.locator('button.dropdown-filter__btn--all').first().click();
    await page.waitForSelector('.filters-desktop', { state: 'visible' });

    const sellerSection = page.locator('.filters-desktop__item--fsupplier');
    await sellerSection.scrollIntoViewIfNeeded();

    try {
        this.log(onLog, "info", "   - Попытка нажать 'Показать все'...");
        const showAllButton = sellerSection.locator('button.filter__show-all');
        await showAllButton.waitFor({ state: 'visible', timeout: 3000 });
        await showAllButton.click();
        this.log(onLog, "success", "   - Кнопка 'Показать все' нажата.");
        await this.randomDelay(1000, 1500);
    } catch (e) {
        this.log(onLog, "warning", "   - Кнопка 'Показать все' не найдена.");
    }

    this.log(onLog, "info", "   - Прокрутка списка продавцов...");
    const sellerList = sellerSection.locator('ul.filter__list');
    await this.scrollElement(sellerList);
    this.log(onLog, "success", "   - Список продавцов прокручен.");

    this.log(onLog, "info", "   - Извлечение всех имен продавцов...");
    const sellerLocators = sellerList.locator('span.checkbox-with-text__text');
    const sellerNames = await sellerLocators.evaluateAll((elements) =>
      elements.map((el) => (el.textContent || "").trim()).filter(name => name.length > 2 && !/^\d/.test(name))
    );
    
    this.log(onLog, "success", `✅ Найдено ${sellerNames.length} валидных продавцов для анализа.`);
    return sellerNames;
  }

  private async processSellers(sellerNames: string[], options: ScraperOptions) {
    const { sessionId, config, onLog, onProgress } = options;
    // Resume mode: skip already saved sellers for this CONFIG (not only session)
    const existingWbIds = await storage.getSellerWbIdsByConfig(config.id);
    const existingSet = new Set(existingWbIds);
    this.log(onLog, "info", `🔁 Режим продолжения: пропустим уже сохраненных продавцов (${existingSet.size})`);

    const totalSellers = sellerNames.length;
    let processedCount = 0;
    let qualifiedCount = 0;
    
    onProgress({ totalSellers, processedSellers: 0, qualifiedSellers: 0 });

    this.log(onLog, "info", "⚙️ Панель фильтров уже открыта, начинаем поиск ID...");
    const sellerSection = this.page!.locator('.filters-desktop__item--fsupplier');
    await sellerSection.scrollIntoViewIfNeeded();

    this.log(onLog, "info", "🖥️ Открытие рабочего ОКНА для анализа продавцов...");
    const workerPage = await this.browser!.newPage();

    for (const sellerName of sellerNames) {
      if (this.shouldStop) {
        this.log(onLog, "warning", "⛔ Скрапинг остановлен пользователем.");
        break;
      }
      
      this.log(onLog, "info", `🔄 Обработка ${processedCount + 1}/${totalSellers}: ${sellerName}`);
      let sellerData: Omit<SellerData, 'wbId'> & { wbId: string | null } = { 
          wbName: sellerName, 
          wbId: null, 
          inn: null, 
          firmName: null,
          firmAddress: null,
          totalSales: null, 
          monthsOnPlatform: null, 
          salesPerMonth: null, 
          meetsThreshold: false 
      };

      try {
        sellerData.wbId = await this.findSellerId(this.page!, sellerName, onLog);
        if (sellerData.wbId && existingSet.has(sellerData.wbId)) {
          this.log(onLog, "info", `↩️ Пропуск уже обработанного продавца ${sellerName} (wbId: ${sellerData.wbId})`);
          continue;
        }
        
        if (sellerData.wbId) {
          await workerPage.goto(`https://www.wildberries.ru/seller/${sellerData.wbId}`, { waitUntil: "domcontentloaded" });

          await this.randomDelay(1000, 1000);
          sellerData.totalSales = await this.extractTotalSales(workerPage);

          await this.randomDelay(1000, 1000);
          sellerData.monthsOnPlatform = await this.extractMonthsOnPlatform(workerPage);

          if (sellerData.totalSales && sellerData.monthsOnPlatform) {
            sellerData.salesPerMonth = Math.round(sellerData.totalSales / sellerData.monthsOnPlatform);
            sellerData.meetsThreshold = sellerData.salesPerMonth >= config.minSalesPerMonth;
            this.log(onLog, "info", `${sellerName}: ${sellerData.salesPerMonth} продаж/мес. -> ${sellerData.meetsThreshold ? '✓' : '✗'}`);

            if (sellerData.meetsThreshold) {
              // Попытки найти ИНН до 3 раз
              let attempts = 0;
              while (attempts < 3 && !sellerData.inn) {
                attempts++;
                await this.randomDelay(800, 1200);
                const info = await this.extractSellerInfo(workerPage, onLog);
                sellerData.inn = info.inn;
                sellerData.firmName = info.firmName ?? sellerData.firmName;
                sellerData.firmAddress = info.firmAddress ?? sellerData.firmAddress;
                if (!sellerData.inn) {
                  this.log(onLog, "warning", `ИНН не найден для ${sellerName}. Повторная попытка (${attempts}/3)...`);
                }
              }

              if (sellerData.inn) {
                qualifiedCount++;
                this.log(onLog, "success", `🎉 ${sellerName} квалифицирован (ИНН: ${sellerData.inn})`);
              } else {
                this.log(onLog, "warning", `ИНН не найден для ${sellerName} после 3 попыток.`);
              }
            }
          } else {
            this.log(onLog, "warning", `Статистика не найдена для ${sellerName}.`);
          }
        } else {
            this.log(onLog, "warning", `Не удалось найти ID для продавца ${sellerName}.`);
        }
      } catch (error: any) {
        this.log(onLog, "error", `Ошибка при обработке ${sellerName}: ${error.message}`);
      } finally {
        // Save all sellers that have wbId (for tracking purposes)
        if (sellerData.wbId) {
            const createdSeller = await storage.createSeller({ sessionId, ...sellerData, wbId: sellerData.wbId });
            if (!createdSeller) {
                this.log(onLog, "info", `Продавец "${sellerName}" (wbId: ${sellerData.wbId}) уже существует в базе данных`);
            } else {
                this.log(onLog, "info", `Продавец "${sellerName}" сохранен в базе данных`);
            }
        } else {
            this.log(onLog, "warning", `Продавец "${sellerName}" не будет сохранен, так как его wbId не найден.`);
        }
        processedCount++;
        onProgress({ totalSellers, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
      }
    }

    await workerPage.close();
    this.log(onLog, "info", "✅ Рабочее окно закрыто.");
    
    this.log(onLog, "success", `📊 Результат: Обработано: ${processedCount}, Квалифицировано: ${qualifiedCount}`);
  }

  // --- Вспомогательные методы ---
  
  // ⭐️ ИЗМЕНЕНИЕ: Возвращен самый гибкий "гибридный" метод поиска ID
  private async findSellerId(page: Page, sellerName: string, onLog: ScraperOptions["onLog"]): Promise<string | null> {
    const sellerSection = page.locator('.filters-desktop__item--fsupplier');
    let wbId: string | null = null;
    
    try {
      // Add overall timeout for the entire operation
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Timeout: поиск ID продавца занял слишком много времени')), 30000);
      });
      
      const searchPromise = this.performSellerIdSearch(page, sellerSection, sellerName, onLog);
      
      wbId = await Promise.race([searchPromise, timeoutPromise]);
    } catch (e: any) {
        this.log(onLog, 'warning', `   - Ошибка при поиске ID для "${sellerName}": ${e.message}`);
    } finally {
      try {
        const sellerCheckbox = sellerSection.locator('span.checkbox-with-text__text', { hasText: new RegExp(`^${sellerName}$`, 'i') });
        if (await sellerCheckbox.isVisible()) {
          await sellerCheckbox.click();
        }
        await this.randomDelay(1000, 1500);
        await sellerSection.locator('input.j-search-filter').clear();
      } catch {
        this.log(onLog, 'warning', `   - Не удалось сбросить фильтр для "${sellerName}".`);
      }
    }
    
    return wbId;
  }

  private async performSellerIdSearch(page: Page, sellerSection: any, sellerName: string, onLog: ScraperOptions["onLog"]): Promise<string | null> {
    const searchInput = sellerSection.locator('input.j-search-filter');
    await searchInput.fill(sellerName);
    await this.randomDelay(800, 1200);

    const responsePromise = page.waitForResponse(
      async (response) => {
          // 1. Проверяем URL запроса (для GET-запросов)
          if (response.url().includes('fsupplier=')) {
              return true;
          }
          // 2. Проверяем тело (Payload) (для POST-запросов)
          if (response.request().method() === 'POST') {
              try {
                  const postData = await response.request().postData();
                  if (postData && postData.includes('"fsupplier"')) {
                      return true;
                  }
              } catch (e) { /* Игнорируем ошибки */ }
          }
          return false;
      },
      { timeout: 15000 }
    );

    const sellerCheckbox = sellerSection.locator('span.checkbox-with-text__text', { hasText: new RegExp(`^${sellerName}$`, 'i') });
    await sellerCheckbox.click();
    
    const response = await responsePromise;

    let wbId: string | null = null;
    if (response.url().includes('fsupplier=')) {
        this.log(onLog, 'info', `   - ID найден в URL GET-запроса`);
        const url = new URL(response.url());
        wbId = url.searchParams.get('fsupplier');
    } else if (response.request().method() === 'POST') {
        this.log(onLog, 'info', `   - ID найден в теле POST-запроса (Payload)`);
        const json = await response.json();
        wbId = json.fsupplier?.toString() ?? null;
    }

    if (wbId) {
      this.log(onLog, 'success', `   - ID для "${sellerName}" найден: ${wbId}`);
    }

    return wbId;
  }

  private async extractTotalSales(page: Page): Promise<number | null> {
    try {
      const salesElement = page.locator('p.seller-details__parameter-value--delivered').first();
      const salesText = await salesElement.textContent({ timeout: 5000 });
      return salesText ? parseInt(salesText.replace(/\s/g, '')) : null;
    } catch { return null; }
  }

  private async extractMonthsOnPlatform(page: Page): Promise<number | null> {
    try {
      const timeElement = page.locator('p.seller-details__parameter-value--time').first();
      const timeText = await timeElement.textContent({ timeout: 5000 });
      if (!timeText) return null;
      let totalMonths = 0;
      const yearMatch = timeText.match(/(\d+)\s+год|года|лет/);
      const monthMatch = timeText.match(/(\d+)\s+мес/);
      if (yearMatch) totalMonths += parseInt(yearMatch[1]) * 12;
      if (monthMatch) totalMonths += parseInt(monthMatch[1]);
      return totalMonths > 0 ? totalMonths : 1;
    } catch { return null; }
  }
  
  private async extractSellerInfo(page: Page, onLog: ScraperOptions["onLog"]): Promise<{ inn: string | null; firmName: string | null; firmAddress: string | null; }> {
    try {
      await page.locator('span.seller-details__tip-info').click({ timeout: 5000 });
      
      const tooltip = page.locator('.tooltip-supplier .tooltip__content:has-text("ИНН")');
      await tooltip.waitFor({ state: 'visible', timeout: 5000 });
      
      const tooltipText = await tooltip.textContent();
      
      if (!tooltipText) {
        this.log(onLog, 'warning', '   - [Отладка] Tooltip найден, но он пустой.');
        return { inn: null, firmName: null, firmAddress: null };
      }

      this.log(onLog, 'info', `   - [Отладка] Содержимое tooltip: "${tooltipText.replace(/\n/g, ' | ')}"`);

      const lines = tooltipText.split('\n').map(line => line.trim());
      const firmName = lines.length > 0 ? lines[0] : null;
      const firmAddress = lines.length > 1 ? lines[1] : null;
      
      const innMatch = tooltipText.match(/ИНН:\s*(\d+)/i);
      const inn = innMatch ? innMatch[1] : null;

      this.log(onLog, 'info', `   - Найдено: Имя='${firmName}', Адрес='${firmAddress}', ИНН='${inn}'`);

      return { inn, firmName, firmAddress };

    } catch (error) {
      this.log(onLog, 'warning', `   - [Отладка] Не удалось кликнуть или найти tooltip с текстом "ИНН".`);
      return { inn: null, firmName: null, firmAddress: null };
    }
  }
  
  // --- Служебные методы ---

  private log(onLog: ScraperOptions["onLog"], level: "info" | "success" | "warning" | "error", message: string) {
    onLog(level, message);
    console.log(message);
  }

  private async randomDelay(min = 500, max = 1500) {
    const ms = Math.floor(Math.random() * (max - min + 1)) + min;
    await new Promise(resolve => setTimeout(resolve, ms));
  }
  
  private async scrollElement(element: Locator) {
    await element.evaluate(node => {
        return new Promise<void>(resolve => {
            let lastHeight = 0;
            const interval = setInterval(() => {
                node.scrollTop = node.scrollHeight;
                if (node.scrollTop === lastHeight) {
                    clearInterval(interval);
                    resolve();
                }
                lastHeight = node.scrollTop;
            }, 200);
        });
    });
  }

  private async closeBrowser(onLog: ScraperOptions["onLog"]) {
    if (this.browser) {
      this.log(onLog, "info", "🔄 Закрытие браузера...");
      await this.browser.close();
      this.browser = null;
      this.log(onLog, "success", "✅ Браузер закрыт.");
    }
  }
}