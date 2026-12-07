const { WebSocketV2 } = require('smartapi-javascript');
const angelService = require('./angelService');
const localWebSocketService = require('./localWebSocketService');
const intradayCandleStore = require('./intradayCandleStore');

const TOKEN_MAP = {
    '99926000': 'NIFTY',
    '99926009': 'BANKNIFTY',
    '99926037': 'FINNIFTY'
};

let ws = null;
let isConnected = false;
let reconnectTimer = null;
const subscribedOptionTokens = new Set();
const baselines = {
    NIFTY: { prevClose: 25290.0 },
    BANKNIFTY: { prevClose: 62450.0 },
    FINNIFTY: { prevClose: 28050.0 }
};

async function initBaselines() {
    try {
        const marketLevelsService = require('./marketLevelsService');
        const todayStr = new Date().toISOString().slice(0, 10);
        for (const sym of ['NIFTY', 'BANKNIFTY', 'FINNIFTY']) {
            const levels = await marketLevelsService.getLevels(sym, todayStr).catch(() => null);
            if (levels?.yesterdayOHLC?.close) {
                baselines[sym].prevClose = levels.yesterdayOHLC.close;
            }
        }
    } catch (e) {}
}

function scheduleReconnect(delayMs = 5000) {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
        console.log('[AngelWS] Reconnecting to SmartStream WebSocket...');
        start();
    }, delayMs);
}

async function start() {
    try {
        await angelService.ensureAuthenticated();
        await initBaselines();

        if (!angelService.jwtToken || !angelService.feedToken) {
            console.warn('[AngelWS] Missing session tokens for WebSocket. Retrying in 10s...');
            scheduleReconnect(10000);
            return;
        }

        ws = new WebSocketV2({
            jwttoken: angelService.jwtToken,
            apikey: angelService.apiKey,
            clientcode: angelService.clientCode,
            feedtype: angelService.feedToken
        });

        await ws.connect();
        isConnected = true;
        console.log('🚀 [AngelWS] Connected to Angel One SmartStream WebSocket 2.0!');

        // Handle incoming ticks
        ws.on('tick', (tickData) => {
            handleTick(tickData);
        });

        // Subscribe to NIFTY, BANKNIFTY, FINNIFTY
        ws.fetchData({
            correlationID: 'candlequant_stream',
            action: 1, // Subscribe
            mode: 1,   // LTP Mode (Fastest sub-50ms ticks)
            exchangeType: 1, // nse_cm
            tokens: ['99926000', '99926009', '99926037']
        });

        console.log('📡 [AngelWS] Subscribed to real-time streams for NIFTY, BANKNIFTY, FINNIFTY.');

        // Re-subscribe any active NFO option tokens after reconnect
        if (subscribedOptionTokens.size > 0) {
            ws.fetchData({
                correlationID: 'option_stream_resub',
                action: 1,
                mode: 1,
                exchangeType: 2, // nse_fo
                tokens: Array.from(subscribedOptionTokens)
            });
        }
    } catch (err) {
        console.error('[AngelWS] Connection error:', err.message);
        isConnected = false;
        scheduleReconnect(8000);
    }
}

function subscribeOption(symboltoken) {
    if (!symboltoken) return;
    const tokenStr = String(symboltoken).trim();
    if (subscribedOptionTokens.has(tokenStr)) return;
    subscribedOptionTokens.add(tokenStr);

    if (ws && isConnected) {
        try {
            ws.fetchData({
                correlationID: `opt_${tokenStr}`,
                action: 1, // Subscribe
                mode: 1,   // LTP
                exchangeType: 2, // nse_fo (NFO)
                tokens: [tokenStr]
            });
            console.log(`📡 [AngelWS] Subscribed to LIVE NFO option stream: token ${tokenStr}`);
        } catch (e) {}
    }
}

function unsubscribeOption(symboltoken) {
    if (!symboltoken) return;
    const tokenStr = String(symboltoken).trim();
    if (!subscribedOptionTokens.has(tokenStr)) return;
    subscribedOptionTokens.delete(tokenStr);

    if (ws && isConnected) {
        try {
            ws.fetchData({
                correlationID: `opt_unsub_${tokenStr}`,
                action: 0, // Unsubscribe
                mode: 1,
                exchangeType: 2,
                tokens: [tokenStr]
            });
        } catch (e) {}
    }
}

function handleTick(data) {
    try {
        if (!data || !data.token || !data.last_traded_price) return;

        const rawToken = String(data.token).replace(/["\\]/g, '').trim();
        const exchangeType = Number(data.exchange_type);

        // Handle NFO Option Tick (exchange_type === 2)
        if (exchangeType === 2 || subscribedOptionTokens.has(rawToken)) {
            const optionLtp = Number(data.last_traded_price) / 100;
            if (!optionLtp || isNaN(optionLtp) || optionLtp <= 0) return;
            try {
                const daemon = require('../engine/liveTradingDaemon');
                if (daemon) {
                    daemon.cachedOptionQuotes = daemon.cachedOptionQuotes || {};
                    daemon.cachedOptionQuotes[rawToken] = {
                        ltp: optionLtp,
                        timestamp: Date.now()
                    };
                    daemon.guardActivePosition();
                }
            } catch (e) {}
            return;
        }

        const symbol = TOKEN_MAP[rawToken];
        if (!symbol) return;

        const spot = Number(data.last_traded_price) / 100;
        if (!spot || isNaN(spot) || spot <= 0) return;

        const prevClose = baselines[symbol]?.prevClose || spot;
        const points = Number((spot - prevClose).toFixed(2));
        const change = Number(((points / prevClose) * 100).toFixed(2));

        const quote = {
            symbol,
            spot,
            points,
            change,
            prevClose,
            timestamp: Date.now()
        };

        // 1. Update live 5-minute candle store & daemon in-memory cache directly (ZERO REST calls)
        intradayCandleStore.onTick(symbol, spot, quote.timestamp);
        try {
            const daemon = require('../engine/liveTradingDaemon');
            if (daemon && daemon.cachedQuotes) {
                daemon.cachedQuotes[symbol] = quote;
                // Trigger instant tick-by-tick risk evaluation for open positions
                daemon.guardActivePosition();
                // Trigger continuous 5th-minute strategy evaluation directly on socket tick
                daemon.onLiveCandleTick();
            }
        } catch (e) {}

        // 2. Broadcast immediately to all connected browsers
        localWebSocketService.broadcastTick(symbol, quote);
    } catch (e) {
        // Silently swallow parse errors to prevent tick stutter
    }
}

function stop() {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (ws) {
        try {
            ws.close();
        } catch (e) {}
        ws = null;
    }
    isConnected = false;
    console.log('[AngelWS] WebSocket disconnected.');
}

module.exports = {
    start,
    stop,
    subscribeOption,
    unsubscribeOption,
    handleTick,
    subscribedOptionTokens
};
