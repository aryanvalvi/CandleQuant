const { WebSocketServer, WebSocket } = require('ws');

let wss = null;
const clients = new Set();

function init(server) {
    wss = new WebSocketServer({ server, path: '/ws/market' });

    wss.on('connection', (ws) => {
        clients.add(ws);

        // Send current cached quotes immediately upon connection
        try {
            const daemon = require('../engine/liveTradingDaemon');
            if (daemon && daemon.cachedQuotes) {
                ws.send(JSON.stringify({
                    type: 'SNAPSHOT',
                    quotes: daemon.cachedQuotes,
                    timestamp: Date.now()
                }));
            }
        } catch (e) {}

        ws.on('close', () => {
            clients.delete(ws);
        });

        ws.on('error', () => {
            clients.delete(ws);
        });
    });

    console.log('⚡ [Local WebSocket] Client streaming hub active on /ws/market');
}

/**
 * Broadcast live tick to all connected browser clients
 */
function broadcastTick(symbol, quote) {
    if (!wss || clients.size === 0) return;
    const payload = JSON.stringify({
        type: 'TICK',
        symbol,
        quote,
        timestamp: Date.now()
    });

    for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
        }
    }
}

module.exports = {
    init,
    broadcastTick
};
