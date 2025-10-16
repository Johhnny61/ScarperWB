import { chromium, Browser, Page } from "playwright";
import { storage } from "./storage"; 
import fs from 'fs'; 
import fetch from 'node-fetch'; 
import { AbortController } from 'abort-controller'; 
import * as XLSX from 'xlsx'; // ⭐️ ДОБАВЛЕНО: Импорт для чтения и записи XLSX
import type { InsertSeller } from "@shared/schema"; 


// =========================================================================
// ТИПИЗАЦИЯ И ИНТЕРФЕЙСЫ
// =========================================================================

interface ScrapingConfig { id: string; minSalesPerMonth: number; } 

interface CustomConfig extends ScrapingConfig {
    searchQuery: string;
    countriesFilterIds: number[];
}

interface SellerFromList { 
    wbId: string;
    wbName: string;
}

interface ScraperOptions {
  sessionId: string;
  config: CustomConfig; 
  sellersList?: SellerFromList[]; // Опциональный прямой список продавцов
  onLog: (level: "info" | "success" | "warning" | "error", message: string) => void;
  onProgress: (data: { totalSellers: number; processedSellers: number; qualifiedSellers: number }) => void;
}


// =========================================================================
// КОНСТАНТЫ И НАСТРОЙКИ
// =========================================================================

const HEADLESS_MODE = false;
const DUMMY_URL = 'https://www.wildberries.ru/';
const API_BASE_URL = 'https://u-search.wb.ru/exactmatch/sng/common/v18/search';
const API_TIMEOUT_MS = 40000; 
const RESET_COUNT = 50; 
// Пути к файлам
const SELLERS_RAW_FILE_PATH = (configId: string) => `server/sellersRaw-${configId}.json`; 
const SELLERS_XLSX_FILE_PATH = (configId: string) => `server/sellers_list-${configId}.xlsx`; // Путь к XLSX

// =========================================================================
// КЛАСС СКРАПЕРА
// =========================================================================
export class WildberriesScraper {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private workerPage: Page | null = null;
  private shouldStop = false;

  // --- МЕТОД: ЗАПУСК (С ПОДДЕРЖКОЙ ПРЯМОГО СПИСКА) ---
  async start(options: ScraperOptions) {
    const { onLog, config, sellersList } = options;
    this.log(onLog, "info", "🚀 ========== СТАРТ КОНВЕЙЕРА КВАЛИФИКАЦИИ ПРОДАВЦОВ ==========");
    
    let sellersToProcess: SellerFromList[] = [];
    
    try {
        // =========================================================================
        // 1) ОПРЕДЕЛЕНИЕ СПИСКА ПРОДАВЦОВ
        // =========================================================================

        if (sellersList && sellersList.length > 0) {
            // Сценарий А: Список продавцов передан напрямую
            this.log(onLog, "info", `📋 Получен список из ${sellersList.length} продавцов для обработки`);
            sellersToProcess = sellersList;
        } else {
            // Сценарий Б: Загрузка из XLSX файлов (старая логика)
            const rawFilePath = SELLERS_RAW_FILE_PATH(config.id);
            const xlsxFilePath = SELLERS_XLSX_FILE_PATH(config.id);
            
            if (fs.existsSync(xlsxFilePath)) {
                // XLSX существует -> загружаем и продолжаем
                this.log(onLog, "info", `📦 Найден локальный файл ${xlsxFilePath}. Загрузка списка продавцов для обработки...`);
                sellersToProcess = this.loadSellersFromXLSX(xlsxFilePath, onLog);
            } else {
                // XLSX отсутствует -> создаем его
                
                // 1. Проверяем/Создаем сырой JSON файл (через API)
                if (!fs.existsSync(rawFilePath)) {
                    this.log(onLog, "info", "🔍 XLSX не найден. Сырой JSON не найден. Выполняется API-запрос...");
                    await this.fetchAndSaveSellersToRawFile(config, onLog, rawFilePath);
                } else {
                    this.log(onLog, "info", "🔍 XLSX не найден. Сырой JSON найден. Начинаем конвертацию...");
                }

                // 2. Конвертируем сырой JSON в XLSX
                this.processRawSellersData(rawFilePath, xlsxFilePath, onLog); 
                
                // 3. Загружаем из только что созданного XLSX
                sellersToProcess = this.loadSellersFromXLSX(xlsxFilePath, onLog);
            }
        }
        
        if (sellersToProcess.length === 0) {
            this.log(onLog, "warning", "⚠️ Список продавцов для обработки пуст. Завершение работы.");
            return;
        }

        const finalSellersList = sellersToProcess;
            
        this.log(onLog, "success", `✅ Найдено ${finalSellersList.length} продавцов. Начинаем квалификацию.`);
        
        // =========================================================================
        // 2) ОТКРЫВАЕМ БРАУЗЕР И НАЧИНАЕМ СКРАПИНГ
        // =========================================================================

        await this.initializeBrowser(onLog);
        if (!this.browser) throw new Error("Браузер не был инициализирован.");
        this.workerPage = await this.browser.newPage();
        
        await this.workerPage.route(/\.(png|jpe?g|webp|gif|css|woff2|ttf|svg|ico)/i, route => route.abort());
        this.log(onLog, "info", "🔒 Блокировка ресурсов для ускорения.");
        
        await this.workerPage.goto(DUMMY_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
        this.log(onLog, "info", "✅ Сессия на workerPage установлена. Начинаем квалификацию...");

        await this.processSellersFromList(options, finalSellersList);

    } catch (error: any) {
      this.log(onLog, "error", `❌ Критическая ошибка: ${error.message}`);
      throw error;
    } finally {
      if (this.workerPage) await this.workerPage.close();
      await this.closeBrowser(onLog);
      this.log(onLog, "info", "👋 ========== СКРАПИНГ ЗАВЕРШЕН ==========");
    }
  }

  // --- НОВЫЙ МЕТОД: АВТОМАТИЧЕСКАЯ КОНВЕРТАЦИЯ СЫРОГО JSON В XLSX ---
  private processRawSellersData(rawFilePath: string, processedFilePath: string, onLog: ScraperOptions["onLog"]): void {
      try {
          const fileContent = fs.readFileSync(rawFilePath, 'utf-8');
          const data = JSON.parse(fileContent);

          const filters = data?.data?.filters;
          const supplierFilter = filters?.find((f: any) => f.key === 'fsupplier');
          const rawSellers = supplierFilter?.items;
          
          if (!Array.isArray(rawSellers)) {
              throw new Error('Некорректная структура API ответа: не найден массив продавцов.');
          }

          // Форматирование данных для XLSX
          const sellerData = [
              ["ID Продавца", "Название Продавца"] // Заголовок
          ];
          
          const structuredSellers = rawSellers.map((seller: any) => {
              return [
                  (seller.id || '').toString(), 
                  (seller.name || '').trim()
              ];
          }).filter((row: string[]) => row[0].length > 0);

          sellerData.push(...structuredSellers);

          // Создание и запись XLSX файла
          const worksheet = XLSX.utils.aoa_to_sheet(sellerData);
          const workbook = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(workbook, worksheet, "Продавцы Wildberries");
          XLSX.writeFile(workbook, processedFilePath);
          
          this.log(onLog, 'success', `💾 Автоматически создан XLSX файл с ${structuredSellers.length} продавцами: ${processedFilePath}.`);

      } catch (error: any) {
          this.log(onLog, 'error', `❌ Ошибка автоматической конвертации сырого файла: ${error.message}`);
          throw error; 
      }
  }

  // --- МЕТОД: ЗАГРУЗКА СПИСКА ИЗ XLSX ФАЙЛА (Скорректирован) ---
  private loadSellersFromXLSX(filePath: string, onLog: ScraperOptions["onLog"]): SellerFromList[] {
      try {
          const workbook = XLSX.readFile(filePath);
          const sheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[sheetName];
          
          // Преобразование данных в массив массивов, пропуская заголовок (header: 1)
          const list: string[][] = XLSX.utils.sheet_to_json(worksheet, { 
            header: 1, 
            raw: false, 
          }); 
          
          if (list.length < 2) { 
              throw new Error("Файл XLSX пуст или содержит только заголовок.");
          }
          
          // Пропускаем первую строку (заголовок) и форматируем
          const structuredList: SellerFromList[] = list.slice(1).map(row => {
                const wbId = (row[0] || '').toString();
                const wbName = (row[1] || '').toString();

                if (!wbId || !wbName) {
                    this.log(onLog, 'warning', `Пропущена строка с неполными данными: [${row.join(', ')}]`);
                    return null;
                }
                
                return {
                    wbId: wbId, 
                    wbName: wbName, 
                }
            }).filter(item => item !== null) as SellerFromList[];

          return structuredList;
      } catch (error: any) {
          this.log(onLog, 'error', `❌ Ошибка чтения/парсинга ${filePath}: ${error.message}`);
          return [];
      }
  }

  // --- МЕТОД: API-СБОР И СОХРАНЕНИЕ СЫРОГО ОТВЕТА (Без изменений) ---
  private async fetchAndSaveSellersToRawFile(config: CustomConfig, onLog: ScraperOptions["onLog"], filePath: string): Promise<void> {
    const countryCodes = (config.countriesFilterIds ?? []).join(';');
    const encodedQuery = encodeURIComponent(config.searchQuery);
    const fullUrl = `${API_BASE_URL}?ab_testing=false&appType=1&curr=rub&dest=286&f14177451=${countryCodes}&filters=ffsupplier&hide_dflags=131072&hide_dtype=11&lang=ru&query=${encodedQuery}&resultset=filters&spp=30&suppressSpellcheck=false`;

    this.log(onLog, 'info', `🌐 Отправка API-запроса: ${config.searchQuery}, Страны: ${countryCodes}`);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS); 
    
    try {
        const response = await fetch(fullUrl, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (!response.ok) {
            throw new Error(`HTTP Error: ${response.status}`);
        }

        const data: any = await response.json(); 
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
        this.log(onLog, 'success', `💾 Сырой API-ответ успешно сохранен в ${filePath}.`);
    } catch (error: any) {
        clearTimeout(timeoutId); 
        if (error.name === 'AbortError') {
             this.log(onLog, 'error', `❌ API Request timed out after ${API_TIMEOUT_MS / 1000} seconds.`);
             throw new Error('API Request timed out.');
        }
        this.log(onLog, 'error', `❌ Критическая ошибка API-сбора: ${error.message}`);
        throw error; 
    }
  }
  
  // --- МЕТОД: ОБРАБОТКА СПИСКА И УСЛОВНОЕ СОХРАНЕНИЕ (Без изменений) ---
  private async processSellersFromList(options: ScraperOptions, sellersList: SellerFromList[]) {
    const { config, onLog, onProgress, sessionId } = options;
    
    const totalSellers = sellersList.length;
    let processedSellers = 0;
    let qualifiedSellers = 0;

    this.log(onLog, "info", `🎯 Начинаем квалификацию ${totalSellers} продавцов.`);

    for (const seller of sellersList) {
      if (this.shouldStop) {
        this.log(onLog, "warning", "⏹️ Остановка по запросу пользователя");
        break;
      }

      try {
        // Периодический сброс страницы для предотвращения утечек памяти
        if (processedSellers > 0 && processedSellers % RESET_COUNT === 0) {
            this.log(onLog, "info", `🔄 Сброс рабочей страницы после ${RESET_COUNT} продавцов.`);
            await this.workerPage!.goto(DUMMY_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
            await new Promise(resolve => setTimeout(resolve, 500)); 
        }
          
        this.log(onLog, "info", `🔍 Обработка продавца: ${seller.wbName} (ID: ${seller.wbId})`);
        
        const sellerUrl = `https://www.wildberries.ru/seller/${seller.wbId}`;
        // 2) ОТКРЫВАЛ БРАУЗЕР, ОБРАБАТЫВАЕТ ПРОДАВЦА
        await this.workerPage!.goto(sellerUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
        
        const sellerInfo = await this.extractSellerInfo(this.workerPage!, seller.wbId, seller.wbName, onLog);
        
        // ПРОВЕРЯЕТ ПОРОГ
        const meetsThreshold = this.checkThresholds(sellerInfo, config);
        
        // 3) И ЕСЛИ ОН ПРОХОДИТ ПОРОГ, ТО ТОЛЬКО ТОГДА СОХРАНЯЕТ ЕГО В БАЗУ
        if (meetsThreshold) {
            const finalSellerRecord: InsertSeller = {
                configId: config.id,
                sessionId: sessionId, 
                wbId: seller.wbId,
                wbName: seller.wbName,
                isQualified: true, // Квалифицирован
                // Включаем все собранные данные
                ...sellerInfo, 
            }
            // ЕДИНСТВЕННАЯ операция записи в базу
            await storage.createSeller(finalSellerRecord as InsertSeller);
            
            qualifiedSellers++;
            this.log(onLog, "success", `✅ Квалифицирован и сохранен в БД: ${seller.wbName} (Продаж/мес: ${sellerInfo.salesPerMonth})`);
        } else {
            this.log(onLog, "info", `❌ Не прошел пороги. В базу данных не сохраняется: ${seller.wbName}`);
        }

        processedSellers++;
        onProgress({ totalSellers, processedSellers, qualifiedSellers });

      } catch (error: any) {
        this.log(onLog, "error", `❌ Ошибка обработки продавца ${seller.wbName}: ${error.message}`);
        processedSellers++;
        onProgress({ totalSellers, processedSellers, qualifiedSellers });
      }
    }
    this.log(onLog, "success", `🎉 Обработка завершена! Обработано: ${processedSellers}, Квалифицировано: ${qualifiedSellers}`);
  }
  
  // --- ВСПОМОГАТЕЛЬНЫЕ МЕТОДЫ (Без изменений) ---

  private async initializeBrowser(onLog: ScraperOptions["onLog"]) {
    this.log(onLog, "info", "🌐 Запуск браузера...");
    this.browser = await chromium.launch({
      headless: HEADLESS_MODE,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    this.page = await this.browser.newPage(); 
    this.log(onLog, "success", "✅ Браузер и страница успешно созданы.");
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

  private async extractSellerInfo(page: Page, wbId: string, wbName: string, onLog: ScraperOptions["onLog"]): Promise<any> {
    const MAX_ATTEMPTS = 3;
    let inn: string | null = null;
    let firmName: string | null = null;
    let firmAddress: string | null = null;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        await page.locator('span.seller-details__tip-info').click({ timeout: 5000 });
        const tooltip = page.locator('.tooltip-supplier .tooltip__content:has-text("ИНН")');
        await tooltip.waitFor({ state: 'visible', timeout: 5000 });
        const tooltipText = await tooltip.textContent();
        
        if (tooltipText) {
          const lines = tooltipText.split('\n').map(line => line.trim()).filter(l => l.length > 0);
          firmName = lines.length > 0 ? lines[0] : null; 
          
          let foundAddress = lines.length > 1 
            ? lines.find((l, i) => i > 0 && !l.startsWith('ИНН:') && l !== firmName) 
            : undefined;
          firmAddress = foundAddress ?? null; 

          const innMatch = tooltipText.match(/ИНН:\s*(\d+)/i);
          inn = innMatch ? innMatch[1] : null;
          if (inn) break; 
        }
        
        if (attempt < MAX_ATTEMPTS) await this.randomDelay(1000, 2000);
      } catch (error) {
        if (attempt < MAX_ATTEMPTS) await this.randomDelay(1000, 2000);
      }
    }
    
    const totalSales = await this.extractTotalSales(page);
    const monthsOnPlatform = await this.extractMonthsOnPlatform(page);
    const salesPerMonth = (totalSales && monthsOnPlatform && monthsOnPlatform > 0) ? Math.round(totalSales / monthsOnPlatform) : 0;

    return {
      wbName,
      wbId,
      inn,
      firmName: firmName ?? null,
      firmAddress: firmAddress ?? null,
      totalSales,
      monthsOnPlatform,
      salesPerMonth,
      meetsThreshold: false 
    };
  }

  private checkThresholds(sellerInfo: any, config: CustomConfig): boolean {
    if (!sellerInfo.salesPerMonth) return false;
    return sellerInfo.salesPerMonth >= config.minSalesPerMonth;
  }
  
  private log(onLog: ScraperOptions["onLog"], level: "info" | "success" | "warning" | "error", message: string) {
    onLog(level, message);
    console.log(message);
  }

  private async randomDelay(min = 500, max = 1500) {
    const ms = Math.floor(Math.random() * (max - min + 1)) + min;
    await new Promise(resolve => setTimeout(resolve, ms));
  }

  stop() { this.shouldStop = true; }
  
  private async closeBrowser(onLog: ScraperOptions["onLog"]) {
    if (this.browser) {
      this.log(onLog, "info", "🔄 Закрытие браузера...");
      await this.browser.close();
      this.browser = null;
      this.log(onLog, "success", "✅ Браузер закрыт.");
    }
  }
}