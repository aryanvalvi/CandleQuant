/**
 * CSV Historical Data Importer
 * 
 * Ingests historical 5-minute candle data from standard CSV exports
 * (TradingView, Zerodha Kite, Yahoo Finance, or NSE historical dumps),
 * groups them into trading sessions, aligns prior day OHLC for CPR,
 * and formats them into the standard format for BacktestEngine.
 */

const fs = require('fs');
const path = require('path');

/**
 * Parses a CSV file into historical trading sessions
 * 
 * Supported column headers (case-insensitive):
 * - Date / Time / Timestamp
 * - Open
 * - High
 * - Low
 * - Close
 * - Volume (optional)
 * 
 * @param {string} filePath - Absolute or relative path to CSV file
 * @param {string} symbol - 'NIFTY' | 'BANKNIFTY'
 * @returns {Array<object>} Array of structured trading day sessions
 */
function importFromCSV(filePath, symbol = 'NIFTY') {
    if (!fs.existsSync(filePath)) {
        throw new Error(`CSV file not found at: ${filePath}`);
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);

    if (lines.length < 2) {
        throw new Error('CSV file is empty or missing data rows.');
    }

    const header = lines[0].split(',').map(h => h.trim().toLowerCase());
    
    // Find column indices
    const timeIdx = header.findIndex(h => h.includes('time') || h.includes('date'));
    const openIdx = header.findIndex(h => h === 'open');
    const highIdx = header.findIndex(h => h === 'high');
    const lowIdx = header.findIndex(h => h === 'low');
    const closeIdx = header.findIndex(h => h === 'close');
    const volIdx = header.findIndex(h => h.includes('vol'));

    if (timeIdx === -1 || openIdx === -1 || highIdx === -1 || lowIdx === -1 || closeIdx === -1) {
        throw new Error(`Invalid CSV headers. Found: [${header.join(', ')}]. Required: Date/Time, Open, High, Low, Close.`);
    }

    const rawCandles = [];
    for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(',').map(p => p.trim());
        if (parts.length <= closeIdx) continue;

        const timeStr = parts[timeIdx];
        const open = parseFloat(parts[openIdx]);
        const high = parseFloat(parts[highIdx]);
        const low = parseFloat(parts[lowIdx]);
        const close = parseFloat(parts[closeIdx]);
        const volume = volIdx !== -1 ? parseFloat(parts[volIdx]) || 0 : 0;

        if (isNaN(open) || isNaN(high) || isNaN(low) || isNaN(close)) continue;

        // Parse date into ISO format
        let isoTime = timeStr;
        try {
            isoTime = new Date(timeStr).toISOString();
        } catch (e) {
            isoTime = timeStr;
        }

        rawCandles.push({
            time: isoTime,
            open,
            high,
            low,
            close,
            volume
        });
    }

    // Sort ascending by time
    rawCandles.sort((a, b) => new Date(a.time) - new Date(b.time));

    // Group by day ('YYYY-MM-DD')
    const dayMap = new Map();
    rawCandles.forEach(c => {
        const dateKey = c.time.split('T')[0] || c.time.split(' ')[0];
        if (!dayMap.has(dateKey)) {
            dayMap.set(dateKey, []);
        }
        dayMap.get(dateKey).push(c);
    });

    const dates = Array.from(dayMap.keys()).sort();
    const historicalDays = [];
    let prevDailyOHLC = null;

    for (let i = 0; i < dates.length; i++) {
        const dStr = dates[i];
        const dayCandles = dayMap.get(dStr);

        if (dayCandles.length < 20) continue; // Skip partial sessions

        const sessionOHLC = {
            open: dayCandles[0].open,
            high: Math.max(...dayCandles.map(c => c.high)),
            low: Math.min(...dayCandles.map(c => c.low)),
            close: dayCandles[dayCandles.length - 1].close
        };

        historicalDays.push({
            date: dStr,
            symbol,
            candleCount: dayCandles.length,
            sessionOHLC,
            priorDailyOHLC: prevDailyOHLC ? { ...prevDailyOHLC } : null,
            candles: dayCandles
        });

        prevDailyOHLC = { ...sessionOHLC };
    }

    // Save formatted JSON output for instant reuse
    const dataDir = path.resolve(__dirname, '../../data/historical');
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }
    const outputPath = path.join(dataDir, `${symbol.toUpperCase()}_5m.json`);
    fs.writeFileSync(outputPath, JSON.stringify({
        symbol,
        importedAt: new Date().toISOString(),
        totalDays: historicalDays.length,
        totalCandles: rawCandles.length,
        startDate: historicalDays[0]?.date,
        endDate: historicalDays[historicalDays.length - 1]?.date,
        days: historicalDays
    }, null, 2), 'utf-8');

    return {
        totalDays: historicalDays.length,
        totalCandles: rawCandles.length,
        startDate: historicalDays[0]?.date,
        endDate: historicalDays[historicalDays.length - 1]?.date,
        savedPath: outputPath,
        days: historicalDays
    };
}

module.exports = {
    importFromCSV
};

