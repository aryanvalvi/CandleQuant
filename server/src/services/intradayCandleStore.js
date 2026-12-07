const angelService = require('./angelService');

class IntradayCandleStore {
    constructor() {
        this.candlesBySymbol = {
            NIFTY: [],
            BANKNIFTY: [],
            FINNIFTY: []
        };
        this.dateBySymbol = {};
        this.seedPromises = {};
        this.lastFailedSeed = {};
        this.seedFailedCount = {};
        this.seedSucceededDate = {};
    }

    getTodayStr(d = new Date()) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    /**
     * Format timestamp into 5-minute IST bucket ISO string (e.g. "2026-12-04T09:40:00+05:30")
     */
    get5mBucketIso(tsMs = Date.now()) {
        const d = new Date(tsMs);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const bucketMin = Math.floor(d.getMinutes() / 5) * 5;
        const mm = String(bucketMin).padStart(2, '0');
        return {
            dateStr: `${y}-${m}-${day}`,
            hm: `${hh}:${mm}`,
            isoTime: `${y}-${m}-${day}T${hh}:${mm}:00+05:30`
        };
    }

    /**
     * Update the in-memory 5-minute candle series from a live WebSocket tick (ZERO REST calls)
     */
    onTick(symbol, spot, tsMs = Date.now()) {
        const sym = String(symbol || '').toUpperCase();
        if (!this.candlesBySymbol[sym] || !spot || isNaN(spot)) return;

        const { dateStr, hm, isoTime } = this.get5mBucketIso(tsMs);
        if (hm < '09:15' || hm > '15:30') return;

        // Reset store if a new trading day started
        if (this.dateBySymbol[sym] !== dateStr) {
            this.candlesBySymbol[sym] = [];
            this.dateBySymbol[sym] = dateStr;
        }

        const list = this.candlesBySymbol[sym];
        const last = list[list.length - 1];

        if (last && last.time === isoTime) {
            if (spot > last.high) last.high = spot;
            if (spot < last.low) last.low = spot;
            last.close = spot;
        } else {
            list.push({
                time: isoTime,
                open: spot,
                high: spot,
                low: spot,
                close: spot,
                volume: 0
            });
        }
    }

    /**
     * Seed today's historical 5m candles ONCE per day per symbol, then rely 100% on WebSocket ticks
     */
    async ensureSeeded(symbol) {
        const sym = String(symbol || '').toUpperCase();
        const todayStr = this.getTodayStr();

        // Already seeded from Angel One today? Return immediately!
        if (this.seedSucceededDate[sym] === todayStr && this.candlesBySymbol[sym].length >= 2) {
            return this.candlesBySymbol[sym];
        }

        // Stop hammering REST if we already tried seeding 3 times today (WebSocket ticks will build candles live)
        if ((this.seedFailedCount[sym] || 0) >= 3 && this.dateBySymbol[sym] === todayStr) {
            return this.candlesBySymbol[sym] || [];
        }

        // Cooldown 60s after a failed seed so we don't spam Angel One REST
        if (this.lastFailedSeed[sym] && (Date.now() - this.lastFailedSeed[sym] < 60000)) {
            return this.candlesBySymbol[sym] || [];
        }

        if (this.seedPromises[sym]) {
            return this.seedPromises[sym];
        }

        this.seedPromises[sym] = (async () => {
            try {
                const now = new Date();
                const currentHM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                const endHM = currentHM > '15:30' ? '15:30' : currentHM;

                if (endHM < '09:15') {
                    return this.candlesBySymbol[sym] || [];
                }

                const fromDateObj = new Date(now);
                fromDateObj.setDate(fromDateObj.getDate() - 7);
                const fromStr = this.getTodayStr(fromDateObj);

                const rawCandles = await angelService.getCandleData(
                    sym,
                    'FIVE_MINUTE',
                    `${fromStr} 09:15`,
                    `${todayStr} ${endHM}`
                );

                if (Array.isArray(rawCandles) && rawCandles.length > 0) {
                    // Merge historical candles with any newer WebSocket-built candles
                    const map = new Map();
                    for (const c of rawCandles) {
                        map.set(c.time, { ...c });
                    }
                    for (const wc of (this.candlesBySymbol[sym] || [])) {
                        if (!map.has(wc.time)) {
                            map.set(wc.time, wc);
                        } else {
                            // Keep latest live high/low/close if WebSocket already ticked this bucket
                            const existing = map.get(wc.time);
                            existing.high = Math.max(existing.high, wc.high);
                            existing.low = Math.min(existing.low, wc.low);
                            existing.close = wc.close;
                        }
                    }

                    const merged = Array.from(map.values()).sort((a, b) => (a.time < b.time ? -1 : 1));
                    this.candlesBySymbol[sym] = merged;
                    this.dateBySymbol[sym] = todayStr;
                    this.seedSucceededDate[sym] = todayStr;
                    console.log(`🕯️ [CandleStore] Seeded ${merged.length} 5m candles for ${sym} (WebSocket ticks will maintain live from here).`);
                }
            } catch (err) {
                this.lastFailedSeed[sym] = Date.now();
                this.seedFailedCount[sym] = (this.seedFailedCount[sym] || 0) + 1;
                this.dateBySymbol[sym] = todayStr;
                console.warn(`[CandleStore] Seed notice for ${sym}: ${err.message}`);
            } finally {
                delete this.seedPromises[sym];
            }
            return this.candlesBySymbol[sym] || [];
        })();

        return this.seedPromises[sym];
    }

    /**
     * Returns today's 5m candles only (used by liveTradingDaemon & masterEngine so candles[0] is today 09:15)
     */
    async getCandles(symbol) {
        const sym = String(symbol || '').toUpperCase();
        await this.ensureSeeded(sym);
        const todayStr = this.getTodayStr();
        return (this.candlesBySymbol[sym] || []).filter(c => String(c.time || '').startsWith(todayStr));
    }

    /**
     * Returns multi-day (last 5-7 days + today live) 5m candles for the Live Candlestick Chart
     */
    async getMultiDayCandles(symbol) {
        const sym = String(symbol || '').toUpperCase();
        await this.ensureSeeded(sym);
        return [...(this.candlesBySymbol[sym] || [])];
    }
}

module.exports = new IntradayCandleStore();
