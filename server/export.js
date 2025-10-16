// export.js (Утилита для создания XLSX из сырого JSON)

import fs from 'fs';
import * as XLSX from 'xlsx';

// Получаем configId из аргументов командной строки
const configId = process.argv[2]; 

if (!configId) {
    console.error("\n❌ Ошибка: Необходимо указать configId в качестве аргумента командной строки (e.g., node export.js 123).");
    process.exit(1);
}

const FILENAME_IN = `server/sellersRaw-${configId}.json`; 
const FILENAME_OUT = `server/sellers_list-${configId}.xlsx`; 

/**
 * Читает сырой JSON от Wildberries, извлекает список продавцов и 
 * сохраняет его в XLSX файл.
 */
function extractAndExportSellers() {
    console.log(`\n🔄 Запуск обработки файла "${FILENAME_IN}" и создание XLSX...`);
    try {
        // 1. Чтение и парсинг JSON-файла
        const fileContent = fs.readFileSync(FILENAME_IN, 'utf-8');
        const data = JSON.parse(fileContent);

        // 2. Навигация и извлечение данных
        const filters = data?.data?.filters;
        if (!filters || !Array.isArray(filters)) {
            throw new Error('Некорректная структура: отсутствует массив "filters".');
        }

        const supplierFilter = filters.find(f => f.key === 'fsupplier');
        if (!supplierFilter || !supplierFilter.items || !Array.isArray(supplierFilter.items)) {
            throw new Error('Не удалось найти фильтр "fsupplier" или его массив "items" с продавцами.');
        }

        const rawSellers = supplierFilter.items;

        // 3. Форматирование данных для XLSX
        const sellerData = [
            // Заголовок таблицы
            ["ID Продавца", "Название Продавца"] 
        ];
        
        const structuredSellers = rawSellers.map(seller => {
            if (seller.id && seller.name) {
                return [
                    seller.id.toString(), // Первый столбец: wbId
                    seller.name.trim()    // Второй столбец: wbName
                ];
            }
            return null;
        }).filter(item => item !== null);

        sellerData.push(...structuredSellers);

        if (sellerData.length <= 1) { 
            console.log('Не найдено данных продавцов для экспорта.');
            return;
        }

        // 4. Создание и запись XLSX файла
        const worksheet = XLSX.utils.aoa_to_sheet(sellerData);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Продавцы Wildberries");
        
        XLSX.writeFile(workbook, FILENAME_OUT);

        console.log(`\n✅ Успех! Файл "${FILENAME_OUT}" создан.`);
        console.log(`Обнаружено и экспортировано ${structuredSellers.length} продавцов.`);

    } catch (error) {
        if (error.code === 'ENOENT') {
            console.error(`\n❌ Ошибка: Файл "${FILENAME_IN}" не найден. Запустите скрапер, чтобы он получил сырые данные.`);
        } else {
            console.error(`\n❌ Критическая ошибка при экспорте: ${error.message}`);
        }
    }
}

extractAndExportSellers();