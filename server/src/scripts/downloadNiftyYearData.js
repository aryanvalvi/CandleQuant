const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const angelService = require('../services/angelService');

const DISK_CACHE_DIR = path.resolve(__dirname, '../../data');
const OUT_FILE = path.join(DISK_CACHE_DIR, '.candles_NIFTY_1year.json');

async function downloadYearData() {
    console.log('--- Starting 1-Year NIFTY Historical Data Download ---');
    await angelService.ensureAuthenticated();

    // 1. Fetch Daily Candles
    console.log('[1/2] Fetching daily candles (2025-08-01 to 2026-11-13)...');
    let dailyCandles = [];
    try {
        dailyCandles = await angelService.getCandleData('NIFTY', 'ONE_DAY', '2025-08-01 09:15', '2026-11-13 15:30');
        console.log(`✓ Daily candles retrieved: ${dailyCandles.length}`);
    } catch (e) {
        console.error('Failed to fetch daily candles:', e.message);
        process.exit(1);
    }

    // 2. Fetch 5-Minute Candles month by month
    const slices = [
        { from: '2025-09-20 09:15', to: '2025-10-31 15:30', name: 'Sep-Oct 2025' },
        { from: '2025-11-01 09:15', to: '2025-11-30 15:30', name: 'Nov 2025' },
        { from: '2025-12-01 09:15', to: '2025-12-31 15:30', name: 'Dec 2025' },
        { from: '2026-01-01 09:15', to: '2026-01-31 15:30', name: 'Jan 2026' },
        { from: '2026-02-01 09:15', to: '2026-02-28 15:30', name: 'Feb 2026' },
        { from: '2026-03-01 09:15', to: '2026-03-31 15:30', name: 'Mar 2026' },
        { from: '2026-04-01 09:15', to: '2026-04-30 15:30', name: 'Apr 2026' },
        { from: '2026-05-01 09:15', to: '2026-05-31 15:30', name: 'May 2026' },
        { from: '2026-06-01 09:15', to: '2026-06-30 15:30', name: 'Jun 2026' },
        { from: '2026-07-01 09:15', to: '2026-07-31 15:30', name: 'Jul 2026' },
        { from: '2026-08-01 09:15', to: '2026-08-31 15:30', name: 'Aug 2026' },
        { from: '2026-09-01 09:15', to: '2026-09-30 15:30', name: 'Sep 2026' },
        { from: '2026-10-01 09:15', to: '2026-10-31 15:30', name: 'Oct 2026' },
        { from: '2026-11-01 09:15', to: '2026-11-13 15:30', name: 'Nov 2026' }
    ];

    console.log(`[2/2] Fetching 5-minute candles across ${slices.length} monthly slices...`);
    const candleMap = new Map();

    for (let i = 0; i < slices.length; i++) {
        const s = slices[i];
        process.stdout.write(`  [${i + 1}/${slices.length}] Fetching ${s.name} (${s.from.slice(0, 10)} to ${s.to.slice(0, 10)})... `);
        
        let attempts = 0;
        let success = false;
        while (attempts < 3 && !success) {
            attempts++;
            try {
                const chunk = await angelService.getCandleData('NIFTY', 'FIVE_MINUTE', s.from, s.to);
                if (Array.isArray(chunk)) {
                    chunk.forEach(c => candleMap.set(c.time, c));
                    console.log(`✓ Got ${chunk.length} candles (Total unique: ${candleMap.size})`);
                    success = true;
                }
            } catch (err) {
                console.log(`Retry attempt ${attempts} after error: ${err.message}`);
                await new Promise(r => setTimeout(r, 4000));
            }
        }
        // Small delay between slices to respect API
        await new Promise(r => setTimeout(r, 1000));
    }

    const fiveMinCandles = Array.from(candleMap.values()).sort((a, b) => new Date(a.time) - new Date(b.time));
    console.log(`\nAll done! Total 5m candles gathered: ${fiveMinCandles.length}`);
    if (fiveMinCandles.length > 0) {
        console.log(`Range: ${fiveMinCandles[0].time} to ${fiveMinCandles[fiveMinCandles.length - 1].time}`);
    }

    const compiledData = {
        timestamp: Date.now(),
        symbol: 'NIFTY',
        dailyCandles,
        fiveMinCandles
    };

    if (!fs.existsSync(DISK_CACHE_DIR)) {
        fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
    }

    fs.writeFileSync(OUT_FILE, JSON.stringify(compiledData));
    console.log(`Saved compiled cache to: ${OUT_FILE}`);

    // Also copy to .candles_NIFTY_365.json so backtestEngine can pick it up directly
    const cache365File = path.join(DISK_CACHE_DIR, '.candles_NIFTY_365.json');
    fs.writeFileSync(cache365File, JSON.stringify(compiledData));
    console.log(`Saved copy to: ${cache365File}`);
}

downloadYearData().catch(e => {
    console.error('Fatal error:', e);
});

