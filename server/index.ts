// Canlı etkinlik sunucusu: TikTok adaptörü / panel / simülatör -> WebSocket ile yayın ekranlarına.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { timingSafeEqual, createHash } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  DEFAULT_CONFIG, mergeConfig, sanitizeUser,
  type ClientMessage, type GameConfig, type LiveEvent, type ServerMessage, type ServerStatus, type OverlayStatus,
} from '../shared/types';
import { TikTokLiveConnectorAdapter } from './adapters/TikTokLiveConnectorAdapter';
import { randomEvent } from '../shared/simulator';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 8787);
const DATA_DIR = join(ROOT, 'server', 'data');
const CONFIG_FILE = join(DATA_DIR, 'config.json');
const DIST = join(ROOT, 'dist');
// Panel şifresi: sunucu internette yayınlanıyorsa MUTLAKA ayarlayın (Render bunu otomatik üretir).
const ADMIN_KEY = (process.env.ADMIN_KEY ?? '').trim();
const hash = (v: string) => createHash('sha256').update(v).digest();
// Kopyala-yapıştırda eklenebilen boşluk, görünmez karakter ve tırnakları temizle
const normKey = (v: string) => v.normalize('NFKC').replace(/[\s\u200B-\u200D\u2060\uFEFF"'`]/g, '');
const ADMIN_NORM = normKey(ADMIN_KEY);
const keyOk = (k: unknown) => !ADMIN_KEY || (typeof k === 'string' && timingSafeEqual(hash(normKey(k)), hash(ADMIN_NORM)));

let config: GameConfig = DEFAULT_CONFIG;
try {
  if (existsSync(CONFIG_FILE)) config = mergeConfig(DEFAULT_CONFIG, JSON.parse(readFileSync(CONFIG_FILE, 'utf8')));
} catch (e) { console.warn('Ayar dosyası okunamadı, varsayılanlar kullanılıyor', e); }

let saveTimer: NodeJS.Timeout | null = null;
function saveConfig() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(CONFIG_FILE, JSON.stringify(config, null, 2));
  }, 300);
}

const status: ServerStatus = {
  tiktok: { state: 'disconnected', username: null, message: 'Bağlı değil — simülasyon modu', adapter: 'tiktok-live-connector' },
  overlays: 0,
  admins: 0,
};
let lastOverlayStatus: OverlayStatus | null = null;

// ---------- HTTP (üretimde derlenmiş istemciyi sunar) ----------
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp',
};
const http = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, status }));
    return;
  }
  let p = normalize(decodeURIComponent(url.pathname)).replace(/^([.][.][/\\])+/, '');
  if (p.endsWith('/')) p += 'index.html';
  const file = join(DIST, p);
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error();
    // index.html önbelleğe alınmasın (güncellemeler hemen görünsün); hash'li dosyalar uzun süre önbellekte kalabilir
    const cache = extname(file) === '.html' ? 'no-cache, no-store, must-revalidate' : p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
    res.end(await readFile(file));
  } catch {
    try {
      res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache, no-store, must-revalidate' });
      res.end(await readFile(join(DIST, 'index.html')));
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('İstemci derlenmemiş. Geliştirme için "npm run dev" ile Vite adresini açın, üretim için "npm run build".');
    }
  }
});

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 64 * 1024 });
const roles = new Map<WebSocket, 'overlay' | 'admin'>();
const authed = new WeakSet<WebSocket>();

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
function broadcast(msg: ServerMessage, role?: 'overlay' | 'admin') {
  const data = JSON.stringify(msg);
  for (const [ws, r] of roles) if ((!role || r === role) && ws.readyState === WebSocket.OPEN) ws.send(data);
}
function pushStatus() {
  status.overlays = [...roles.values()].filter((r) => r === 'overlay').length;
  status.admins = [...roles.values()].filter((r) => r === 'admin').length;
  broadcast({ t: 'status', status });
}
// Panel için son olaylar (teşhis: TikTok'tan gerçekten olay geliyor mu?)
const eventLog: LiveEvent[] = [];
let logTimer: NodeJS.Timeout | null = null;
function emitEvent(ev: LiveEvent) {
  broadcast({ t: 'event', event: ev }, 'overlay');
  eventLog.unshift(ev);
  if (eventLog.length > 15) eventLog.length = 15;
  if (!logTimer) logTimer = setTimeout(() => { logTimer = null; broadcast({ t: 'eventLog', events: eventLog }, 'admin'); }, 400);
}

wss.on('connection', (ws) => {
  roles.set(ws, 'overlay');
  send(ws, { t: 'config', config });
  send(ws, { t: 'status', status });
  if (lastOverlayStatus) send(ws, { t: 'overlayStatus', status: lastOverlayStatus });
  send(ws, { t: 'eventLog', events: eventLog });
  pushStatus();

  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    switch (msg.t) {
      case 'hello': {
        roles.set(ws, msg.role === 'admin' ? 'admin' : 'overlay');
        const ok = keyOk(msg.key);
        if (ok) authed.add(ws);
        if (msg.role === 'admin') send(ws, { t: 'auth', ok, required: !!ADMIN_KEY });
        pushStatus();
        break;
      }
      case 'event': case 'setConfig': case 'command': case 'tiktokConnect': case 'tiktokDisconnect':
        if (!authed.has(ws)) { send(ws, { t: 'auth', ok: false, required: true }); return; }
        break;
    }
    switch (msg.t) {
      case 'event': {
        const e = msg.event as LiveEvent;
        if (!e || !['like', 'follow', 'gift', 'join'].includes(e.kind)) return;
        emitEvent({ ...e, user: sanitizeUser(e.user), ts: Date.now(), source: 'admin' } as LiveEvent);
        break;
      }
      case 'setConfig':
        config = mergeConfig(config, msg.config ?? {});
        config.maxCars = Math.max(1, Math.min(80, Math.floor(config.maxCars)));
        config.likeThreshold = Math.max(1, Math.floor(config.likeThreshold));
        saveConfig();
        broadcast({ t: 'config', config });
        break;
      case 'command': broadcast({ t: 'command', command: msg.command }, 'overlay'); break;
      case 'overlayStatus': lastOverlayStatus = msg.status; broadcast({ t: 'overlayStatus', status: msg.status }, 'admin'); break;
      case 'tiktokConnect': {
        const u = String(msg.username ?? '').replace(/^@/, '').trim();
        if (!/^[\w.]{2,32}$/.test(u)) {
          status.tiktok = { ...status.tiktok, state: 'error', message: 'Geçersiz kullanıcı adı' };
          pushStatus();
          return;
        }
        status.tiktok.username = u;
        status.tiktok.messages = 0; status.tiktok.frames = 0; status.tiktok.types = {};
        tiktok.connect(u).catch((e) => console.error(e));
        break;
      }
      case 'tiktokDisconnect': tiktok.disconnect(); status.tiktok.username = null; break;
      default: break;
    }
  });
  ws.on('close', () => { roles.delete(ws); pushStatus(); });
  ws.on('error', () => {});
});

// ---------- TikTok adaptörü ----------
const tiktok = new TikTokLiveConnectorAdapter();
status.tiktok.adapter = tiktok.name;
tiktok.onEvent(emitEvent);
let rawPush: NodeJS.Timeout | null = null;
tiktok.onRaw?.((kind) => {
  if (kind === 'frame') { status.tiktok.frames = (status.tiktok.frames ?? 0) + 1; }
  else {
    status.tiktok.messages = (status.tiktok.messages ?? 0) + 1;
    const t = (status.tiktok.types ??= {});
    t[kind] = (t[kind] ?? 0) + 1;
  }
  status.tiktok.lastMessageAt = Date.now();
  if (!rawPush) rawPush = setTimeout(() => { rawPush = null; pushStatus(); }, 2000);
});
tiktok.onState((state, message) => {
  status.tiktok = { ...status.tiktok, state, message };
  console.log(`[tiktok] ${state}: ${message}`);
  pushStatus();
});
TikTokLiveConnectorAdapter.isAvailable().then((ok) => {
  if (!ok) { status.tiktok.state = 'unavailable'; status.tiktok.message = 'tiktok-live-connector kurulu değil — simülasyon modu'; return; }
  // TIKTOK_USERNAME ayarlıysa sunucu her açılışta otomatik bağlanır; yayın kapalıysa artan aralıklarla yeniden dener
  const auto = (process.env.TIKTOK_USERNAME ?? '').replace(/^@/, '').trim();
  if (/^[\w.]{2,32}$/.test(auto)) {
    status.tiktok.username = auto;
    status.tiktok.auto = true;
    console.log(`[tiktok] otomatik bağlanma: @${auto}`);
    tiktok.connect(auto).catch((e) => console.error(e));
  }
});

// ---------- Otomatik demo (TikTok bağlı değilken) ----------
setInterval(() => {
  if (!config.autoDemo || status.tiktok.state === 'connected' || status.overlays === 0) return;
  const n = 1 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) emitEvent(randomEvent());
}, 900);

http.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
  console.log(`\n🚗 Düğün Konvoyu sunucusu: http://localhost:${PORT}`);
  const webPort = process.env.NODE_ENV === 'production' ? PORT : 5173; // geliştirmede arayüzü Vite sunar
  for (const ip of ips) console.log(`   iPhone (aynı Wi-Fi): http://${ip}:${webPort}/#/admin`);
  console.log('   WebSocket yolu: /ws');
  console.log(ADMIN_KEY ? '   Panel şifresi: AKTİF (ADMIN_KEY)\n' : '   UYARI: ADMIN_KEY ayarlı değil — panel şifresiz (yalnızca ev ağında kullanın)\n');
});
