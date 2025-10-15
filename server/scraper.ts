import { chromium, Browser, Page, Locator } from "playwright";
import { storage } from "./storage";
import type { ScrapingConfig } from "@shared/schema";

interface ScraperOptions {
  sessionId: string;
  config: ScrapingConfig;
  onLog: (level: "info" | "success" | "warning" | "error", message: string) => void;
  onProgress: (data: { totalSellers: number; processedSellers: number; qualifiedSellers: number }) => void;
}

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
    
    console.log('\n🚀 ========== СТАРТ СКРАПИНГА ==========');
    console.log(`📋 Session ID: ${options.sessionId}`);
    console.log(`🔗 URL: ${config.searchUrl}`);
    console.log(`🌍 Страны: ${config.countries}`);
    console.log(`📊 Мин. продаж/месяц: ${config.minSalesPerMonth}`);
    console.log('=====================================\n');
    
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
        console.log('⚠️  Продавцы не найдены после применения фильтров.');
        return;
      }

      await this.processSellers(sellerNames, options);

    } catch (error: any) {
      this.log(onLog, "error", `❌ Критическая ошибка: ${error.message}`);
      console.log('\n❌ ========== КРИТИЧЕСКАЯ ОШИБКА ==========');
      console.log(`💥 ${error.message}`);
      console.log(`📍 Stack: ${error.stack}`);
      console.log('==========================================\n');
      throw error;
    } finally {
      await this.closeBrowser(onLog);
      this.log(onLog, "info", "👋 ========== СКРАПИНГ ЗАВЕРШЕН ==========");
      console.log('👋 ========== СКРАПИНГ ЗАВЕРШЕН ==========\n');
    }
  }

  stop() {
    this.shouldStop = true;
    console.log('\n⛔ ОСТАНОВКА: Получен сигнал остановки');
  }

  private async initializeBrowser(onLog: ScraperOptions["onLog"]) {
    this.log(onLog, "info", "🌐 Запуск браузера...");
    console.log('🌐 Запуск Chromium браузера...');
    console.log(`  Headless режим: ${HEADLESS_MODE ? 'включен' : 'выключен'}`);
    
    this.browser = await chromium.launch({
      headless: HEADLESS_MODE,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    console.log('✅ Браузер запущен успешно');
    
    this.page = await this.browser.newPage();
    console.log('✅ Новая страница создана');
    
    this.log(onLog, "success", "✅ Браузер и страница успешно созданы.");
  }

  private async applyFilters(page: Page, config: ScrapingConfig, onLog: ScraperOptions["onLog"]) {
    this.log(onLog, "info", `🔗 Переход на страницу: ${config.searchUrl}`);
    console.log(`\n🔗 Переход на страницу поиска Wildberries...`);
    console.log(`  URL: ${config.searchUrl}`);
    
    await page.goto(config.searchUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
    console.log('✅ Страница загружена');
    
    try {
        this.log(onLog, "info", "🍪 Попытка принять cookies...");
        console.log('\n🍪 Проверка баннера cookies...');
        
        const cookieButton = page.locator('button.cookies__btn', { hasText: 'Окей' });
        await cookieButton.waitFor({ state: 'visible', timeout: 7000 }); 
        await cookieButton.click();
        
        this.log(onLog, "success", "✅ Cookies приняты.");
        console.log('✅ Cookies приняты');
    } catch (error) {
        this.log(onLog, "warning", "⚠️  Баннер cookies не найден или уже принят.");
        console.log('⚠️  Баннер cookies не найден (возможно уже принят)');
    }

    this.log(onLog, "info", "📋 Открытие панели фильтров...");
    console.log('\n📋 Открытие панели фильтров...');
    
    await page.locator('button.dropdown-filter__btn--all').first().click();
    console.log('🖱️  Клик по кнопке "Все фильтры"');
    
    await page.waitForSelector('.filters-desktop', { state: 'visible' });
    console.log('✅ Панель фильтров открыта');

    this.log(onLog, "info", "📜 Прокрутка к фильтру стран...");
    console.log('\n📜 Прокрутка к фильтру стран...');
    
    try {
        const countrySectionBlock = page.locator('div.filters-desktop__item:has-text("Страна производства")').first();
        await countrySectionBlock.waitFor({ state: 'visible', timeout: 5000 });
        console.log('  🔍 Секция "Страна производства" найдена');
        
        await countrySectionBlock.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'smooth' }));
        this.log(onLog, "success", "✅ Прокрутка к странам выполнена.");
        console.log('  ✅ Прокрутка выполнена');
        
        await this.randomDelay(500, 800);
    } catch (error) {
        this.log(onLog, "error", "❌ Не удалось найти раздел 'Страна производства' для прокрутки.");
        console.log('  ❌ Раздел "Страна производства" не найден!');
        throw new Error("Критическая ошибка: не найден фильтр по странам.");
    }
    
    this.log(onLog, "info", `🌍 Применение фильтров по странам: ${config.countries}`);
    const countries = config.countries.split(',').map(c => c.trim());
    console.log(`\n🌍 Применение фильтров по странам (${countries.length} стран):`);
    
    for (const country of countries) {
      try {
        console.log(`  🔍 Поиск страны: "${country}"...`);
        const countryCheckbox = page.locator('span.checkbox-with-text__text', { hasText: new RegExp(`^${country}$`, 'i') });
        await countryCheckbox.click({ timeout: 5000 });
        
        this.log(onLog, "info", `   - "${country}" выбрана.`);
        console.log(`  ✅ "${country}" выбрана`);
        
        await this.randomDelay();
      } catch (e) {
        this.log(onLog, "warning", `   - Страна "${country}" не найдена.`);
        console.log(`  ⚠️  Страна "${country}" не найдена`);
      }
    }

    this.log(onLog, "info", "🎯 Применение фильтров...");
    console.log('\n🎯 Применение выбранных фильтров...');
    
    await page.locator('button.filters-desktop__btn-main').first().click();
    console.log('🖱️  Клик по кнопке "Показать"');
    
    await page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 });
    
    this.log(onLog, "success", "✅ Фильтры применены.");
    console.log('✅ Фильтры применены, страница обновлена');
    
    this.log(onLog, "info", "⏳ Дополнительная задержка для прогрузки контента...");
    console.log('⏳ Ожидание загрузки контента (1.5-2 сек)...');
    await this.randomDelay(1500, 2000);
    console.log('✅ Контент загружен');
  }
  
  private async getSellerNames(page: Page, onLog: ScraperOptions["onLog"]): Promise<string[]> {
    this.log(onLog, "info", "👥 Получение списка продавцов...");
    console.log('\n👥 ========== ПОЛУЧЕНИЕ СПИСКА ПРОДАВЦОВ ==========');
    
    await page.locator('button.dropdown-filter__btn--all').first().click();
    console.log('🖱️  Повторное открытие панели фильтров...');
    
    await page.waitForSelector('.filters-desktop', { state: 'visible', timeout: 30000 });
    console.log('✅ Панель фильтров открыта');

    const sellerSection = page.locator('.filters-desktop__item--fsupplier');
    console.log('🔍 Поиск секции продавцов (.filters-desktop__item--fsupplier)...');
    
    // Проверка существования элемента перед прокруткой
    try {
      await sellerSection.waitFor({ state: 'attached', timeout: 30000 });
      console.log('✅ Секция продавцов найдена в DOM');
      
      await sellerSection.scrollIntoViewIfNeeded({ timeout: 30000 });
      console.log('📜 Прокрутка к секции продавцов выполнена');
    } catch (error: any) {
      this.log(onLog, "error", `❌ Секция продавцов не найдена: ${error.message}`);
      console.log('❌ КРИТИЧЕСКАЯ ОШИБКА: Секция продавцов (.filters-desktop__item--fsupplier) не найдена!');
      console.log('   Возможные причины:');
      console.log('   1. Wildberries изменил структуру страницы');
      console.log('   2. Страница загружается слишком медленно');
      console.log('   3. Антибот система блокирует автоматизацию');
      console.log('   Попробуйте:');
      console.log('   - Проверить URL страницы в браузере');
      console.log('   - Убедиться что фильтры отображаются корректно');
      throw new Error(`Секция продавцов не найдена на странице. ${error.message}`);
    }

    try {
        this.log(onLog, "info", "   - Попытка нажать 'Показать все'...");
        console.log('🔍 Попытка найти кнопку "Показать все"...');
        
        const showAllButton = sellerSection.locator('button.filter__show-all');
        await showAllButton.waitFor({ state: 'visible', timeout: 3000 });
        await showAllButton.click();
        
        this.log(onLog, "success", "   - Кнопка 'Показать все' нажата.");
        console.log('✅ Кнопка "Показать все" нажата');
        
        await this.randomDelay(1000, 1500);
    } catch (e) {
        this.log(onLog, "warning", "   - Кнопка 'Показать все' не найдена.");
        console.log('⚠️  Кнопка "Показать все" не найдена (продавцов мало)');
    }

    this.log(onLog, "info", "   - Прокрутка списка продавцов...");
    console.log('📜 Прокрутка списка продавцов до конца...');
    
    const sellerList = sellerSection.locator('ul.filter__list');
    await this.scrollElement(sellerList);
    
    this.log(onLog, "success", "   - Список продавцов прокручен.");
    console.log('✅ Список полностью прокручен');

    this.log(onLog, "info", "   - Извлечение всех имен продавцов...");
    console.log('📋 Извлечение имен продавцов...');
    
    const sellerLocators = sellerList.locator('span.checkbox-with-text__text');
    const sellerNames = await sellerLocators.evaluateAll((elements) =>
      elements.map((el) => (el.textContent || "").trim()).filter(name => name.length > 2 && !/^\d/.test(name))
    );
    
    this.log(onLog, "success", `✅ Найдено ${sellerNames.length} валидных продавцов для анализа.`);
    console.log(`\n✅ Найдено ${sellerNames.length} валидных продавцов:`);
    sellerNames.forEach((name, i) => {
      console.log(`  ${i + 1}. ${name}`);
    });
    console.log('===================================================\n');
    
    return sellerNames;
  }

  private async processSellers(sellerNames: string[], options: ScraperOptions) {
    const { sessionId, config, onLog, onProgress } = options;
    const totalSellers = sellerNames.length;
    let processedCount = 0;
    let qualifiedCount = 0;
    
    console.log(`\n📊 ========== НАЧАЛО ОБРАБОТКИ ПРОДАВЦОВ ==========`);
    console.log(`Всего к обработке: ${totalSellers}`);
    console.log(`Порог квалификации: ${config.minSalesPerMonth} продаж/месяц`);
    console.log('===================================================\n');
    
    onProgress({ totalSellers, processedSellers: 0, qualifiedSellers: 0 });

    this.log(onLog, "info", "⚙️ Панель фильтров уже открыта, начинаем поиск ID...");
    console.log('⚙️ Панель фильтров готова для поиска ID продавцов');
    
    const sellerSection = this.page!.locator('.filters-desktop__item--fsupplier');
    await sellerSection.scrollIntoViewIfNeeded();

    this.log(onLog, "info", "🖥️ Открытие рабочего ОКНА для анализа продавцов...");
    console.log('🖥️ Создание рабочей страницы для анализа продавцов...');
    
    const workerPage = await this.browser!.newPage();
    console.log('✅ Рабочая страница создана\n');

    for (const sellerName of sellerNames) {
      if (this.shouldStop) {
        this.log(onLog, "warning", "⛔ Скрапинг остановлен пользователем.");
        console.log('\n⛔ ========== ОСТАНОВКА ==========');
        console.log('Скрапинг остановлен пользователем');
        console.log('=================================\n');
        break;
      }
      
      console.log(`\n${'='.repeat(70)}`);
      console.log(`🔄 Продавец ${processedCount + 1}/${totalSellers}: ${sellerName}`);
      console.log('='.repeat(70));
      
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
        console.log('🔍 Шаг 1: Поиск WB ID...');
        sellerData.wbId = await this.findSellerId(this.page!, sellerName, onLog);
        
        if (sellerData.wbId) {
          console.log(`  ✅ WB ID найден: ${sellerData.wbId}`);
          console.log(`\n🔗 Шаг 2: Переход на страницу продавца...`);
          console.log(`  URL: https://www.wildberries.ru/seller/${sellerData.wbId}`);
          
          await workerPage.goto(`https://www.wildberries.ru/seller/${sellerData.wbId}`, { waitUntil: "domcontentloaded" });
          console.log('  ✅ Страница загружена');

          console.log('\n📊 Шаг 3: Извлечение статистики продаж...');
          await this.randomDelay(1000, 1000);
          sellerData.totalSales = await this.extractTotalSales(workerPage);
          console.log(`  📈 Всего продаж: ${sellerData.totalSales || 'не найдено'}`);

          console.log('📅 Шаг 4: Извлечение времени на платформе...');
          await this.randomDelay(1000, 1000);
          sellerData.monthsOnPlatform = await this.extractMonthsOnPlatform(workerPage);
          console.log(`  ⏰ Месяцев на WB: ${sellerData.monthsOnPlatform || 'не найдено'}`);

          if (sellerData.totalSales && sellerData.monthsOnPlatform) {
            sellerData.salesPerMonth = Math.round(sellerData.totalSales / sellerData.monthsOnPlatform);
            sellerData.meetsThreshold = sellerData.salesPerMonth >= config.minSalesPerMonth;
            
            console.log(`\n💰 Расчет: ${sellerData.totalSales} / ${sellerData.monthsOnPlatform} = ${sellerData.salesPerMonth} продаж/мес`);
            console.log(`🎯 Порог: ${config.minSalesPerMonth} продаж/мес`);
            console.log(`${sellerData.meetsThreshold ? '✅ ПРОХОДИТ порог!' : '❌ НЕ проходит порог'}`);
            
            this.log(onLog, "info", `${sellerName}: ${sellerData.salesPerMonth} продаж/мес. -> ${sellerData.meetsThreshold ? '✓' : '✗'}`);

            if (sellerData.meetsThreshold) {
              console.log('\n🔍 Шаг 5: Извлечение данных компании (ИНН, название, адрес)...');
              await this.randomDelay(1000, 1000);
              const info = await this.extractSellerInfo(workerPage, onLog);
              sellerData.inn = info.inn;
              sellerData.firmName = info.firmName;
              sellerData.firmAddress = info.firmAddress;

              if (sellerData.inn) {
                qualifiedCount++;
                this.log(onLog, "success", `🎉 ${sellerName} квалифицирован (ИНН: ${sellerData.inn})`);
                console.log(`\n🎉 ========== КВАЛИФИЦИРОВАН! ==========`);
                console.log(`  👤 Продавец: ${sellerName}`);
                console.log(`  🏢 Компания: ${sellerData.firmName || 'не указано'}`);
                console.log(`  📍 Адрес: ${sellerData.firmAddress || 'не указано'}`);
                console.log(`  🆔 ИНН: ${sellerData.inn}`);
                console.log(`  📊 Продаж/мес: ${sellerData.salesPerMonth}`);
                console.log(`  🏆 Всего квалифицировано: ${qualifiedCount}`);
                console.log('========================================');
              } else {
                this.log(onLog, "warning", `ИНН не найден для ${sellerName}.`);
                console.log('  ⚠️  ИНН не найден');
              }
            }
          } else {
            this.log(onLog, "warning", `Статистика не найдена для ${sellerName}.`);
            console.log('  ⚠️  Недостаточно данных для анализа');
          }
        } else {
            this.log(onLog, "warning", `Не удалось найти ID для продавца ${sellerName}.`);
            console.log('  ❌ WB ID не найден - пропускаем продавца');
        }
      } catch (error: any) {
        this.log(onLog, "error", `Ошибка при обработке ${sellerName}: ${error.message}`);
        console.log(`\n❌ ОШИБКА при обработке "${sellerName}":`);
        console.log(`   ${error.message}`);
      } finally {
        if (sellerData.wbId) {
            // Проверка на дубликат
            console.log('\n🔍 Проверка на дубликат...');
            const exists = await storage.checkSellerExists(sessionId, sellerData.wbId);
            
            if (exists) {
              this.log(onLog, "warning", `Продавец "${sellerName}" уже существует в текущей сессии (дубликат).`);
              console.log('  ⚠️  Дубликат! Продавец уже был обработан в этой сессии');
            } else {
              console.log('  ✅ Новый продавец, сохраняем...');
              await storage.createSeller({ sessionId, ...sellerData, wbId: sellerData.wbId });
              console.log('  ✅ Сохранено в базу данных');
            }
        } else {
            this.log(onLog, "warning", `Продавец "${sellerName}" не будет сохранен, так как его wbId не найден.`);
            console.log('  ⚠️  Данные не сохранены (нет WB ID)');
        }
        processedCount++;
        onProgress({ totalSellers, processedSellers: processedCount, qualifiedSellers: qualifiedCount });
        
        console.log(`\n📈 Прогресс: ${processedCount}/${totalSellers} (${Math.round(processedCount/totalSellers*100)}%)`);
        console.log(`✅ Квалифицировано: ${qualifiedCount}`);
      }
    }

    await workerPage.close();
    this.log(onLog, "info", "✅ Рабочее окно закрыто.");
    console.log('\n🔄 Рабочая страница закрыта');
    
    this.log(onLog, "success", `📊 Результат: Обработано: ${processedCount}, Квалифицировано: ${qualifiedCount}`);
    console.log(`\n${'='.repeat(70)}`);
    console.log('📊 ========== ИТОГОВАЯ СТАТИСТИКА ==========');
    console.log(`✅ Обработано продавцов: ${processedCount}`);
    console.log(`🎉 Квалифицировано: ${qualifiedCount}`);
    console.log(`❌ Не прошли: ${processedCount - qualifiedCount}`);
    console.log(`📈 Процент квалификации: ${Math.round(qualifiedCount/processedCount*100)}%`);
    console.log('='.repeat(70));
  }

  private async findSellerId(page: Page, sellerName: string, onLog: ScraperOptions["onLog"]): Promise<string | null> {
    const sellerSection = page.locator('.filters-desktop__item--fsupplier');
    let wbId: string | null = null;
    
    try {
      console.log(`  🔎 Ввод имени продавца в поиск...`);
      const searchInput = sellerSection.locator('input.j-search-filter');
      await searchInput.fill(sellerName);
      console.log(`  ✅ Введено: "${sellerName}"`);
      
      await this.randomDelay(800, 1200);
      console.log(`  ⏳ Ожидание ответа от API...`);

      const responsePromise = page.waitForResponse(
        async (response) => {
            // 1. Проверяем URL запроса
            if (response.url().includes('fsupplier=')) {
                console.log(`  📡 Перехвачен GET запрос с fsupplier в URL`);
                return true;
            }
            // 2. Проверяем тело (Payload) POST-запроса
            if (response.request().method() === 'POST') {
                try {
                    const postData = await response.request().postData();
                    if (postData && postData.includes('"fsupplier"')) {
                        console.log(`  📡 Перехвачен POST запрос с fsupplier в теле`);
                        return true;
                    }
                } catch (e) { /* Игнорируем */ }
            }
            return false;
        },
        { timeout: 15000 }
      );

      console.log(`  🖱️  Клик по чекбоксу продавца...`);
      const sellerCheckbox = sellerSection.locator('span.checkbox-with-text__text', { hasText: new RegExp(`^${sellerName}$`, 'i') });
      await sellerCheckbox.click();
      console.log(`  ✅ Чекбокс нажат`);
      
      const response = await responsePromise;
      console.log(`  ✅ API ответ получен`);

      // После получения ответа, определяем, где именно находится ID
      if (response.url().includes('fsupplier=')) {
          this.log(onLog, 'info', `   - ID найден в URL GET-запроса`);
          console.log(`  📍 ID найден в URL параметрах`);
          const url = new URL(response.url());
          wbId = url.searchParams.get('fsupplier');
      } else if (response.request().method() === 'POST') {
          this.log(onLog, 'info', `   - ID найден в теле POST-запроса (Payload)`);
          console.log(`  📍 ID найден в теле POST запроса`);
          const json = await response.json();
          wbId = json.fsupplier?.toString() ?? null;
      }

      if (wbId) {
        this.log(onLog, 'success', `   - ID для "${sellerName}" найден: ${wbId}`);
      }
    } catch (e: any) {
        this.log(onLog, 'warning', `   - Ошибка при поиске ID для "${sellerName}": ${e.message}`);
        console.log(`  ❌ Ошибка поиска ID: ${e.message}`);
    } finally {
      try {
        console.log(`  🔄 Сброс фильтра...`);
        const sellerCheckbox = sellerSection.locator('span.checkbox-with-text__text', { hasText: new RegExp(`^${sellerName}$`, 'i') });
        if (await sellerCheckbox.isVisible()) {
          await sellerCheckbox.click();
          console.log(`  ✅ Чекбокс снят`);
        }
        await this.randomDelay(1000, 1500);
        await sellerSection.locator('input.j-search-filter').clear();
        console.log(`  ✅ Поиск очищен`);
      } catch {
        this.log(onLog, 'warning', `   - Не удалось сбросить фильтр для "${sellerName}".`);
        console.log(`  ⚠️  Не удалось сбросить фильтр`);
      }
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
      console.log('    🔍 Поиск tooltip с данными компании...');
      await page.locator('span.seller-details__tip-info').click({ timeout: 5000 });
      console.log('    ✅ Tooltip открыт');
      
      const tooltip = page.locator('.tooltip-supplier .tooltip__content:has-text("ИНН")');
      await tooltip.waitFor({ state: 'visible', timeout: 5000 });
      console.log('    ✅ Tooltip с ИНН найден');
      
      const tooltipText = await tooltip.textContent();
      
      if (!tooltipText) {
        this.log(onLog, 'warning', '   - [Отладка] Tooltip найден, но он пустой.');
        console.log('    ⚠️  Tooltip пустой');
        return { inn: null, firmName: null, firmAddress: null };
      }

      this.log(onLog, 'info', `   - [Отладка] Содержимое tooltip: "${tooltipText.replace(/\n/g, ' | ')}"`);
      console.log(`    📄 Содержимое tooltip: "${tooltipText.replace(/\n/g, ' | ')}"`);

      const lines = tooltipText.split('\n').map(line => line.trim());
      const firmName = lines.length > 0 ? lines[0] : null;
      const firmAddress = lines.length > 1 ? lines[1] : null;
      
      const innMatch = tooltipText.match(/ИНН:\s*(\d+)/i);
      const inn = innMatch ? innMatch[1] : null;

      this.log(onLog, 'info', `   - Найдено: Имя='${firmName}', Адрес='${firmAddress}', ИНН='${inn}'`);
      console.log(`    📋 Извлечено:`);
      console.log(`      🏢 Компания: ${firmName || 'не найдено'}`);
      console.log(`      📍 Адрес: ${firmAddress || 'не найдено'}`);
      console.log(`      🆔 ИНН: ${inn || 'не найдено'}`);

      return { inn, firmName, firmAddress };

    } catch (error) {
      this.log(onLog, 'warning', `   - [Отладка] Не удалось кликнуть или найти tooltip с текстом "ИНН".`);
      console.log('    ❌ Не удалось извлечь данные из tooltip');
      return { inn: null, firmName: null, firmAddress: null };
    }
  }
  
  private log(onLog: ScraperOptions["onLog"], level: "info" | "success" | "warning" | "error", message: string) {
    onLog(level, message);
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
      console.log('\n🔄 Закрытие браузера...');
      
      await this.browser.close();
      this.browser = null;
      
      this.log(onLog, "success", "✅ Браузер закрыт.");
      console.log('✅ Браузер успешно закрыт');
    }
  }
}
