// İstemci tarafı etkinlik bağlantısı.
// 1) Sunucu varsa WebSocket (/ws) — iPhone paneli ve TikTok adaptörü bu yolla gelir.
// 2) Sunucu yoksa (ör. statik barındırma) aynı tarayıcıdaki sekmeler arasında BroadcastChannel ile
//    "çevrimdışı simülasyon modu": panel ve yayın ekranı yine haberleşir, ayarlar localStorage'da tutulur.
import { DEFAULT_CONFIG, mergeConfig, type ClientMessage, type GameConfig, type ServerMessage } from '../../shared/types';

export type BusMode = 'connecting' | 'online' | 'offline';
const CH = 'dugun-konvoyu-v1';
const LS_KEY = 'dugun-konvoyu-config';
const KEY_LS = 'dugun-konvoyu-admin-key';

export function getAdminKey() { try { return localStorage.getItem(KEY_LS) ?? memKey; } catch { return memKey; } }
let memKey = '';
export function setAdminKey(k: string) {
  memKey = k.normalize('NFKC').replace(/[\s\u200B-\u200D\u2060\uFEFF"'`]/g, '');
  try { localStorage.setItem(KEY_LS, memKey); } catch { /* gizli mod: bellekte tut */ }
}

export class EventBus {
  mode: BusMode = 'connecting';
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private listeners = new Set<(m: ServerMessage) => void>();
  private modeListeners = new Set<(m: BusMode) => void>();
  private retry = 0;
  private timer: number | null = null;
  private closed = false;
  private offlineConfig: GameConfig;

  constructor(private role: 'overlay' | 'admin') {
    this.offlineConfig = loadLocalConfig();
    try {
      this.bc = new BroadcastChannel(CH);
      this.bc.onmessage = (e) => this.onBroadcast(e.data);
    } catch { /* eski tarayıcı */ }
    this.open();
  }

  on(cb: (m: ServerMessage) => void) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  onMode(cb: (m: BusMode) => void) { this.modeListeners.add(cb); cb(this.mode); return () => this.modeListeners.delete(cb); }

  private setMode(m: BusMode) {
    if (this.mode === m) return;
    this.mode = m;
    this.modeListeners.forEach((cb) => cb(m));
    if (m === 'offline') this.emit({ t: 'config', config: this.offlineConfig });
  }

  private emit(m: ServerMessage) { this.listeners.forEach((cb) => cb(m)); }

  private open() {
    if (this.closed) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    let ws: WebSocket;
    try { ws = new WebSocket(url); } catch { this.setMode('offline'); this.schedule(); return; }
    this.ws = ws;
    const failTimer = window.setTimeout(() => { if (ws.readyState !== WebSocket.OPEN) this.setMode('offline'); }, 2500);
    ws.onopen = () => {
      clearTimeout(failTimer);
      if (this.ws !== ws) { ws.close(); return; }
      this.retry = 0;
      ws.send(JSON.stringify({ t: 'hello', role: this.role, key: this.role === 'admin' ? getAdminKey() : undefined } satisfies ClientMessage));
      this.setMode('online');
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      try { this.emit(JSON.parse(e.data)); } catch { /* yoksay */ }
    };
    ws.onclose = () => {
      clearTimeout(failTimer);
      if (this.ws !== ws) return; // eski bağlantı
      this.ws = null;
      this.setMode('offline');
      this.schedule();
    };
    ws.onerror = () => { /* onclose takip eder */ };
  }

  private schedule() {
    if (this.closed || this.timer) return;
    const delay = Math.min(15000, 1000 * 2 ** Math.min(this.retry++, 4));
    this.timer = window.setTimeout(() => { this.timer = null; this.open(); }, delay);
  }

  send(msg: ClientMessage) {
    if (this.mode === 'online' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    // çevrimdışı: yerel sunucu davranışını taklit et
    this.handleOffline(msg, true);
  }

  private handleOffline(msg: ClientMessage, local: boolean) {
    switch (msg.t) {
      case 'event': this.deliver({ t: 'event', event: { ...msg.event, ts: Date.now(), source: msg.event.source ?? 'local' } }, local, 'overlay'); break;
      case 'setConfig':
        this.offlineConfig = mergeConfig(this.offlineConfig, msg.config);
        try { localStorage.setItem(LS_KEY, JSON.stringify(this.offlineConfig)); } catch { /* gizli mod */ }
        this.deliver({ t: 'config', config: this.offlineConfig }, local);
        break;
      case 'command': this.deliver({ t: 'command', command: msg.command }, local, 'overlay'); break;
      case 'overlayStatus': this.deliver({ t: 'overlayStatus', status: msg.status }, local, 'admin'); break;
      case 'tiktokConnect':
        this.emit({ t: 'status', status: { tiktok: { state: 'unavailable', username: null, message: 'Sunucu çalışmıyor: TikTok bağlantısı için "npm run dev" veya "npm start" gerekli. Şu an çevrimdışı simülasyon modu.', adapter: '-' }, overlays: 0, admins: 0 } });
        break;
      default: break;
    }
  }

  private deliver(m: ServerMessage, local: boolean, target?: 'overlay' | 'admin') {
    if (local) this.bc?.postMessage({ m, target });
    if (!target || target === this.role) this.emit(m);
  }

  private onBroadcast(data: { m: ServerMessage; target?: string }) {
    if (this.mode === 'online' || !data?.m) return;
    if (data.m.t === 'config') this.offlineConfig = data.m.config;
    if (!data.target || data.target === this.role) this.emit(data.m);
  }

  get config() { return this.offlineConfig; }

  /** Şifre değişince yeniden bağlan */
  reconnect() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const old = this.ws;
    this.ws = null;
    if (old) { old.onclose = null; old.onmessage = null; old.onerror = null; old.close(); }
    this.open();
  }

  close() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.bc?.close();
    this.listeners.clear();
    this.modeListeners.clear();
  }
}

function loadLocalConfig(): GameConfig {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return mergeConfig(DEFAULT_CONFIG, JSON.parse(raw));
  } catch { /* yoksay */ }
  return DEFAULT_CONFIG;
}
