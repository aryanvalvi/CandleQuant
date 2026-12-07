/**
 * Historical Market Data Downloader
 * 
 * Fetches historical 5-minute and Daily candlestick data from Angel One SmartAPI
 * in rate-limited chunks, aligns each trading day with its prior session's OHLC
 * (required for CPR and Floor Pivots), and persists the dataset locally as JSON.
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const angelService = require('../services/angelService');

// Sleep helper to prevent 403 Rate Limit on Angel One
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Robust fetch with exponential retry for rate limit handling
 */
async function fetchWithRetry(symbol, interval, fromDate, toDate, maxRetries = 4, baseDelay = 3000) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const data = await angelService.getCandleData(symbol, interval, fromDate, toDate);
            return data;
        } catch (err) {
            const isRateLimit = err?.response?.status === 403 || 
                                err?.response?.data?.errorcode === 'AB1021' || 
                                (err.message && err.message.includes('exceeding access rate'));
            
            if (isRateLimit && attempt < maxRetries) {
                const waitTime = baseDelay * attempt;
                console.warn(`[DataDownloader] Rate limit hit. Pausing ${waitTime / 1000}s before retry (${attempt}/${maxRetries})...`);
                await sleep(waitTime);
            } else if (attempt === maxRetries) {
                console.error(`[DataDownloader] Max retries reached for ${fromDate} to ${toDate}: ${err.message}`);
                throw err;
            } else {
                throw err;
            }
        }
    }
    return [];
}

/**
 * Formats a Date object to "YYYY-MM-DD HH:mm"
 */
function formatDateAngel(date, timeStr = '09:15') {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${timeStr}`;
}

/**
 * Formats a Date object to "YYYY-MM-DD"
 */
function toDateString(date) {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

/**
 * Downloads historical data for a given symbol over the last `daysBack` days
 * 
 * @param {object} options
 * @param {string} options.symbol - 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY'
 * @param {number} options.daysBack - Number of calendar days to fetch (e.g. 60)
 * @param {number} [options.chunkDays=20] - Days per chunk request (max 30 for 5m)
 * @param {number} [options.delayMs=1200] - Pause between API calls to avoid rate limits
 * @returns {Promise<object>} Download summary and saved file path
 */
async function downloadHistoricalData({
    symbol = 'NIFTY',
    daysBack = 60,
    chunkDays = 25,
    delayMs = 2000
} = {}) {
    console.log(`\n============================================================`);
    console.log(`[DataDownloader] Starting historical download for ${symbol}`);
    console.log(`[DataDownloader] Range: Last ${daysBack} days in ${chunkDays}-day chunks`);
    console.log(`============================================================\n`);

    // 1. Authenticate with SmartAPI
    console.log('[DataDownloader] Authenticating with Angel One SmartAPI...');
    const isAuth = await angelService.ensureAuthenticated();
    if (!isAuth) {
        throw new Error('Failed to login to Angel One SmartAPI. Check .env credentials');
    }

    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - daysBack);

    const fromDateDaily = formatDateAngel(startDate, '09:00');
    const toDateDaily = formatDateAngel(endDate, '15:30');

    // 2. Fetch Daily OHLC for the entire period
    console.log(`[DataDownloader] Fetching Daily OHLC from ${fromDateDaily} to ${toDateDaily}...`);
    let dailyCandles = [];
    try {
        dailyCandles = await fetchWithRetry(symbol, 'ONE_DAY', fromDateDaily, toDateDaily);
        console.log(`[DataDownloader] ✅ Fetched ${dailyCandles.length} Daily candles.`);
    } catch (err) {
        console.warn(`[DataDownloader] Error fetching Daily candles: ${err.message}. Will derive daily OHLC from 5m candles.`);
    }

    // Build map of daily OHLC by date string: 'YYYY-MM-DD'
    const dailyMap = new Map();
    dailyCandles.forEach(c => {
        const dStr = c.time.split('T')[0];
        dailyMap.set(dStr, {
            date: dStr,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
            volume: c.volume
        });
    });

    await sleep(delayMs);

    // 3. Fetch 5-Minute Candles in Chunks
    console.log(`[DataDownloader] Fetching 5-Minute candles in chunks of ${chunkDays} days...`);
    const all5mCandles = [];
    let currentChunkStart = new Date(startDate);

    let chunkIndex = 1;
    while (currentChunkStart < endDate) {
        let currentChunkEnd = new Date(currentChunkStart);
        currentChunkEnd.setDate(currentChunkEnd.getDate() + chunkDays);
        if (currentChunkEnd > endDate) currentChunkEnd = new Date(endDate);

        const chunkFrom = formatDateAngel(currentChunkStart, '09:15');
        const chunkTo = formatDateAngel(currentChunkEnd, '15:30');

        console.log(`[DataDownloader] [Chunk ${chunkIndex}] Requesting ${chunkFrom} to ${chunkTo}...`);
        try {
            const chunkData = await fetchWithRetry(symbol, 'FIVE_MINUTE', chunkFrom, chunkTo);
            console.log(`[DataDownloader] [Chunk ${chunkIndex}] Received ${chunkData.length} candles.`);
            all5mCandles.push(...chunkData);
        } catch (err) {
            console.error(`[DataDownloader] [Chunk ${chunkIndex}] Failed: ${err.message}`);
        }

        chunkIndex++;
        currentChunkStart = new Date(currentChunkEnd);
        currentChunkStart.setDate(currentChunkStart.getDate() + 1); // Move to next day

        // Polite delay to satisfy Angel One rate limiter
        await sleep(delayMs);
    }

    if (all5mCandles.length === 0) {
        throw new Error('[DataDownloader] No 5-minute candles retrieved. Please check broker connection or date range.');
    }

    // 4. Clean, sort, and deduplicate 5-minute candles
    const candleMap = new Map();
    all5mCandles.forEach(c => candleMap.set(c.time, c));
    const sortedCandles = Array.from(candleMap.values()).sort((a, b) => new Date(a.time) - new Date(b.time));

    console.log(`[DataDownloader] Total unique 5-minute candles downloaded: ${sortedCandles.length}`);

    // 5. Group 5-minute candles by trading session ('YYYY-MM-DD')
    const dayGroups = new Map();
    sortedCandles.forEach(c => {
        const dStr = c.time.split('T')[0];
        if (!dayGroups.has(dStr)) {
            dayGroups.set(dStr, []);
        }
        dayGroups.get(dStr).push(c);
    });

    const tradingDates = Array.from(dayGroups.keys()).sort();
    console.log(`[DataDownloader] Grouped into ${tradingDates.length} trading sessions.`);

    // 6. Build Historical Days with Prior Day's OHLC
    const historicalDays = [];

    for (let i = 0; i < tradingDates.length; i++) {
        const currentDateStr = tradingDates[i];
        const dayCandles = dayGroups.get(currentDateStr);

        // A full day usually has 75 5m candles; accept if >= 40 candles
        if (dayCandles.length < 40) {
            continue;
        }

        // Determine Yesterday's OHLC
        let priorDailyOHLC = null;

        // Try getting from dailyMap first
        if (i > 0) {
            const prevDateStr = tradingDates[i - 1];
            if (dailyMap.has(prevDateStr)) {
                priorDailyOHLC = dailyMap.get(prevDateStr);
            } else {
                // Compute from prev day's 5m candles
                const prevCandles = dayGroups.get(prevDateStr);
                priorDailyOHLC = {
                    date: prevDateStr,
                    open: prevCandles[0].open,
                    high: Math.max(...prevCandles.map(c => c.high)),
                    low: Math.min(...prevCandles.map(c => c.low)),
                    close: prevCandles[prevCandles.length - 1].close
                };
            }
        }

        // Current day's own OHLC
        const dayHigh = Math.max(...dayCandles.map(c => c.high));
        const dayLow = Math.min(...dayCandles.map(c => c.low));
        const dayOpen = dayCandles[0].open;
        const dayClose = dayCandles[dayCandles.length - 1].close;

        // Save session
        historicalDays.push({
            date: currentDateStr,
            symbol,
            candleCount: dayCandles.length,
            sessionOHLC: {
                open: dayOpen,
                high: dayHigh,
                low: dayLow,
                close: dayClose
            },
            priorDailyOHLC, // Used for CPR & Pivots on this day
            candles: dayCandles
        });
    }

    // 7. Save output JSON to disk
    const dataDir = path.resolve(__dirname, '../../data/historical');
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }

    const outputFilePath = path.join(dataDir, `${symbol.toUpperCase()}_5m.json`);
    const outputData = {
        symbol,
        downloadedAt: new Date().toISOString(),
        totalDays: historicalDays.length,
        totalCandles: sortedCandles.length,
        startDate: historicalDays[0]?.date,
        endDate: historicalDays[historicalDays.length - 1]?.date,
        days: historicalDays
    };

    fs.writeFileSync(outputFilePath, JSON.stringify(outputData, null, 2), 'utf-8');
    console.log(`\n[DataDownloader] ✅ Successfully saved dataset to: ${outputFilePath}`);
    console.log(`[DataDownloader] Ready for offline backtesting: ${historicalDays.length} sessions ready.\n`);

    return {
        success: true,
        symbol,
        totalDays: historicalDays.length,
        totalCandles: sortedCandles.length,
        startDate: historicalDays[0]?.date,
        endDate: historicalDays[historicalDays.length - 1]?.date,
        filePath: outputFilePath
    };
}

module.exports = {
    downloadHistoricalData
};

