# Wildberries Seller Scraper

## Обзор проекта
Профессиональное веб-приложение для автоматизированного сбора и анализа данных продавцов Wildberries с использованием Playwright и PostgreSQL.

## Технологический стек
- **Frontend**: React + TypeScript, Wouter, TanStack Query, Shadcn UI, Tailwind CSS
- **Backend**: Express.js, Playwright для веб-автоматизации
- **Database**: PostgreSQL (Neon)
- **Real-time**: WebSocket для обновлений в реальном времени

## Архитектура

### Модели данных
1. **scrapingConfigs** - Конфигурации скрапинга (URL, страны, пороги)
2. **sellers** - Данные продавцов (wb_name, wb_id, ИНН, статистика)
3. **scrapingSessions** - Сессии скрапинга (статус, прогресс, метрики)
4. **scrapingLogs** - Логи процесса (уровень, сообщение, timestamp)

### Функциональность
- Настройка параметров скрапинга через UI
- Автоматическая навигация по Wildberries с Playwright
- Применение фильтров по странам производства
- Извлечение списка продавцов и получение wb_id через перехват API
- Параллельная обработка страниц продавцов
- Расчет продаж/месяц и фильтрация по порогу
- Извлечение ИНН для квалифицированных продавцов
- Real-time обновления через WebSocket
- Отображение результатов в таблице с метриками

### Компоненты UI
- **ConfigPanel** - Форма настройки параметров скрапинга
- **ControlPanel** - Кнопки управления и индикатор статуса
- **StatsCards** - Метрики процесса (всего, обработано, квалифицировано)
- **SellersTable** - Таблица результатов с данными продавцов
- **LogsPanel** - Панель логов в реальном времени
- **Header** - Заголовок с переключателем темы

## Процесс скрапинга

1. Открытие страницы поиска Wildberries
2. Применение фильтров по странам
3. Извлечение списка продавцов
4. Для каждого продавца:
   - Поиск в списке продавцов
   - Получение wb_id через API запрос
   - Переход на страницу продавца
   - Извлечение статистики (продажи, время на платформе)
   - Расчет продаж/месяц
   - Если порог пройден - извлечение ИНН
5. Сохранение результатов в PostgreSQL

## API Endpoints

### Configuration
- `GET /api/config` - Получить текущую конфигурацию
- `POST /api/config` - Сохранить конфигурацию

### Scraping
- `POST /api/scraping/start` - Запустить скрапинг
- `POST /api/scraping/stop` - Остановить скрапинг

### Data
- `GET /api/session/:id` - Получить данные сессии
- `GET /api/sellers/:sessionId` - Получить список продавцов
- `GET /api/logs/:sessionId` - Получить логи

### WebSocket
- `ws://localhost:5000/ws` - Real-time обновления

## Дизайн-система
- Темная тема по умолчанию (Material Design principles)
- Цветовая палитка: глубокий slate фон, яркий синий для действий
- Типографика: Inter для UI, JetBrains Mono для кода/данных
- Отзывчивый layout: sidebar (1/3) + main (2/3)
- Красивые состояния загрузки, ошибок и пустых данных

## Запуск проекта
```bash
npm run dev
```

## Состояние разработки
- ✅ Schema & Frontend - Завершено
- ✅ Backend - Завершено  
- ✅ Integration & Testing - Завершено

## Реализованные функции
- ✅ Полная схема базы данных PostgreSQL
- ✅ Все API endpoints (config, sessions, sellers, logs)
- ✅ WebSocket для real-time обновлений
- ✅ Профессиональный UI с Material Design
- ✅ Playwright scraper с полной логикой
- ✅ Обработка ошибок и edge cases
- ✅ Event listener cleanup для предотвращения утечек памяти
- ✅ Корректная обработка повторных сессий скрапинга

## Известные ограничения
- ⚠️ Playwright требует системные библиотеки недоступные в Replit environment
- 💡 Для production deployment рекомендуется использование:
  - Docker контейнер с установленными Playwright dependencies
  - Dedicated server с полной поддержкой headless browsers
  - Cloud environment (AWS, GCP, Azure) с playwright-driver
