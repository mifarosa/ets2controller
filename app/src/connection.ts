// WebSocket link to the PC bridge (server/server.py).
//
// Phone -> PC: {t:'hello',pin} | {t:'axes',steer,gas,brake} | {t:'btn',id,down}
// PC -> phone: {t:'ready'} | {t:'rumble',large,small} | {t:'error',msg}

export type Status = 'idle' | 'connecting' | 'connected' | 'error';

export interface ConnectionHandlers {
  onStatus: (status: Status, detail?: string) => void;
  onRumble: (large: number, small: number) => void;
}

export const DEFAULT_PORT = 8765;

export function toWsUrl(address: string): string {
  const trimmed = address.trim().replace(/^wss?:\/\//, '');
  const hasPort = /:\d+$/.test(trimmed);
  return `ws://${hasPort ? trimmed : `${trimmed}:${DEFAULT_PORT}`}`;
}

export class Connection {
  private ws: WebSocket | null = null;
  private wanted = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private url = '';
  private pin = '';
  private handlers: ConnectionHandlers;

  constructor(handlers: ConnectionHandlers) {
    this.handlers = handlers;
  }

  connect(address: string, pin: string): void {
    this.disconnect();
    this.wanted = true;
    this.url = toWsUrl(address);
    this.pin = pin;
    this.open();
  }

  disconnect(): void {
    this.wanted = false;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      ws.close();
    }
    this.handlers.onStatus('idle');
  }

  send(msg: object): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private open(): void {
    this.handlers.onStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.handlers.onStatus('error', 'Invalid address');
      return;
    }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', pin: this.pin }));
    ws.onmessage = (e) => {
      let msg: { t?: string; large?: number; small?: number; msg?: string };
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (msg.t === 'ready') this.handlers.onStatus('connected');
      else if (msg.t === 'rumble') this.handlers.onRumble(msg.large ?? 0, msg.small ?? 0);
      else if (msg.t === 'error') {
        // The PC refused us (wrong PIN, or too many tries). Retrying with the same PIN every
        // second cannot work and only extends the lockout, so wait for the user instead.
        this.wanted = false;
        this.handlers.onStatus('error', msg.msg);
      }
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.wanted) return;
      this.handlers.onStatus('connecting', 'Reconnecting…');
      this.retry = setTimeout(() => this.open(), 1000);
    };
  }
}
