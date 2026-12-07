type TickPayload = {
  symbol: string;
  quote: {
    symbol: string;
    spot: number;
    points: number;
    change: number;
    prevClose?: number;
    timestamp?: number;
  };
};

type TickCallback = (payload: TickPayload) => void;
type SnapshotCallback = (quotes: Record<string, any>) => void;

class MarketSocketClient {
  private ws: WebSocket | null = null;
  private tickCallbacks: Set<TickCallback> = new Set();
  private snapshotCallbacks: Set<SnapshotCallback> = new Set();
  private reconnectTimer: any = null;
  public isConnected: boolean = false;

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const backendPort = import.meta.env.VITE_BACKEND_PORT || '5010';
    const host = window.location.hostname === 'localhost' ? `localhost:${backendPort}` : window.location.host;
    const url = import.meta.env.VITE_WS_URL || `${protocol}//${host}/ws/market`;

    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        this.isConnected = true;
        console.log('⚡ [MarketSocket] Connected to CandleQuant real-time tick stream');
      };

      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'TICK' && msg.symbol && msg.quote) {
            for (const cb of this.tickCallbacks) {
              cb({ symbol: msg.symbol, quote: msg.quote });
            }
          } else if (msg.type === 'SNAPSHOT' && msg.quotes) {
            for (const cb of this.snapshotCallbacks) {
              cb(msg.quotes);
            }
          }
        } catch (e) {}
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        this.scheduleReconnect();
      };

      this.ws.onerror = () => {
        this.isConnected = false;
        this.ws?.close();
      };
    } catch (e) {
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, 3000);
  }

  onTick(cb: TickCallback) {
    this.tickCallbacks.add(cb);
    return () => {
      this.tickCallbacks.delete(cb);
    };
  }

  onSnapshot(cb: SnapshotCallback) {
    this.snapshotCallbacks.add(cb);
    return () => {
      this.snapshotCallbacks.delete(cb);
    };
  }
}

export const marketSocket = new MarketSocketClient();
