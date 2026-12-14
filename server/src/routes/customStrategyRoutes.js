const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { getPrisma } = require('../config/prisma');
const { validate, simulateCustomStrategy } = require('../strategies/customStrategy');
const intradayCandleStore = require('../services/intradayCandleStore');
const angelService = require('../services/angelService');

/**
 * Generates clean 5-minute sample candles across 3 trading days if Angel One is offline.
 */
function buildFallbackSampleCandles(symbol = 'NIFTY') {
    const base = symbol === 'BANKNIFTY' ? 52400 : symbol === 'FINNIFTY' ? 24800 : 24500;
    const candles = [];
    const now = new Date();
    let price = base;

    for (let dayOffset = 2; dayOffset >= 0; dayOffset--) {
        const day = new Date(now);
        day.setDate(day.getDate() - dayOffset);
        const dateStr = day.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

        for (let bar = 0; bar < 75; bar++) {
            const totalMin = 9 * 60 + 15 + bar * 5;
            const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
            const mm = String(totalMin % 60).padStart(2, '0');
            const iso = `${dateStr}T${hh}:${mm}:00+05:30`;
            const unix = Math.floor(new Date(iso).getTime() / 1000);

            const drift = Math.sin(bar / 7 + dayOffset) * (base * 0.0008);
            const open = Number(price.toFixed(2));
            const close = Number((open + drift + (bar === 0 ? (dayOffset === 0 ? base * 0.0028 : -base * 0.0012) : 0)).toFixed(2));
            const high = Number((Math.max(open, close) + base * 0.0007).toFixed(2));
            const low = Number((Math.min(open, close) - base * 0.0007).toFixed(2));

            candles.push({ time: unix, open, high, low, close, volume: 10000 + bar * 250 });
            price = close;
        }
    }
    return candles;
}

// GET /api/custom-strategies — list all custom strategies for the logged-in user
router.get('/', protect, async (req, res, next) => {
    try {
        const prisma = getPrisma();
        const userId = String(req.user.id || req.user._id);
        const items = await prisma.customStrategy.findMany({
            where: { userId },
            orderBy: { updatedAt: 'desc' },
        });
        res.json({ success: true, strategies: items });
    } catch (err) {
        next(err);
    }
});

// POST /api/custom-strategies — create or update a custom strategy (disabled until enabled)
router.post('/', protect, async (req, res, next) => {
    try {
        const { name, definition } = req.body;
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 60) {
            return res.status(400).json({ success: false, error: 'Strategy name must be 1-60 characters' });
        }

        const errors = validate(definition);
        if (errors.length) {
            return res.status(400).json({ success: false, errors });
        }

        const prisma = getPrisma();
        const userId = String(req.user.id || req.user._id);
        const cleanName = name.trim();

        const saved = await prisma.customStrategy.upsert({
            where: { userId_name: { userId, name: cleanName } },
            create: { userId, name: cleanName, definition },
            update: { definition, enabled: false, version: { increment: 1 } },
        });

        res.json({ success: true, strategy: saved });
    } catch (err) {
        next(err);
    }
});

// PATCH /api/custom-strategies/:id/toggle — enable or disable a saved custom strategy
router.patch('/:id/toggle', protect, async (req, res, next) => {
    try {
        const prisma = getPrisma();
        const userId = String(req.user.id || req.user._id);
        const existing = await prisma.customStrategy.findFirst({
            where: { id: req.params.id, userId },
        });
        if (!existing) {
            return res.status(404).json({ success: false, error: 'Custom strategy not found' });
        }

        const updated = await prisma.customStrategy.update({
            where: { id: existing.id },
            data: { enabled: Boolean(req.body.enabled) },
        });
        res.json({ success: true, strategy: updated });
    } catch (err) {
        next(err);
    }
});

// DELETE /api/custom-strategies/:id
router.delete('/:id', protect, async (req, res, next) => {
    try {
        const prisma = getPrisma();
        const userId = String(req.user.id || req.user._id);
        await prisma.customStrategy.deleteMany({
            where: { id: req.params.id, userId },
        });
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

// POST /api/custom-strategies/simulate — simulate a JSON definition on historical/live 5m candles
router.post('/simulate', protect, async (req, res) => {
    try {
        const { name = 'Preview Strategy', definition, index = 'NIFTY' } = req.body;
        const symbol = ['NIFTY', 'BANKNIFTY', 'FINNIFTY'].includes(index) ? index : 'NIFTY';

        let candles = [];
        let dataSource = 'SAMPLE_REPLAY';

        // 1. Try Angel One historical 5m candles (last 5 days) if authenticated
        try {
            const to = new Date();
            const from = new Date(to.getTime() - 5 * 24 * 60 * 60 * 1000);
            const fmt = (d) => `${d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })} 09:15`;
            const hist = await angelService.getCandleData(symbol, 'FIVE_MINUTE', fmt(from), `${to.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })} 15:30`);
            if (Array.isArray(hist) && hist.length >= 20) {
                candles = hist;
                dataSource = 'ANGEL_HISTORICAL';
            }
        } catch (_) {
            // Fall through to live cache or sample
        }

        // 2. Try live intraday candle store
        if (!candles.length && typeof intradayCandleStore.getCandles === 'function') {
            const cached = intradayCandleStore.getCandles(symbol);
            if (Array.isArray(cached) && cached.length >= 15) {
                candles = cached;
                dataSource = 'LIVE_CACHE';
            }
        }

        // 3. Fallback sample 5m candles across 3 sessions
        if (!candles.length) {
            candles = buildFallbackSampleCandles(symbol);
            dataSource = 'SAMPLE_REPLAY';
        }

        const result = simulateCustomStrategy(candles, definition, name);
        if (result.error) {
            return res.status(400).json({ success: false, error: result.error, errors: result.errors });
        }

        res.json({ success: true, symbol, dataSource, ...result });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
