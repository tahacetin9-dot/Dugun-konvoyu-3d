// Oyun, sunucu ve yönetim paneli arasında paylaşılan tipler.

export type LiveEvent =
  | { kind: 'like'; user: string; count: number; ts: number; source: EventSource }
  | { kind: 'follow'; user: string; ts: number; source: EventSource }
  | { kind: 'gift'; user: string; giftName: string; diamonds: number; count: number; ts: number; source: EventSource }
  | { kind: 'join'; user: string; ts: number; source: EventSource };

export type EventSource = 'tiktok' | 'admin' | 'simulator' | 'local';

/** Bir hediyenin oyunda tetikleyebileceği aksiyonlar */
export type GiftAction = 'none' | 'addCar' | 'rose' | 'donut' | 'rocket' | 'big1' | 'big2' | 'big3';

export const GIFT_ACTION_LABELS: Record<GiftAction, string> = {
  none: 'Hiçbir şey',
  addCar: 'Konvoya araba ekle',
  rose: 'Gül: en öne geç',
  donut: 'Dans + renkli efekt',
  rocket: 'Kontrollü çarpışma',
  big1: 'Büyük S1: korna + ışık',
  big2: 'Büyük S2: havai fişek + hız',
  big3: 'Büyük S3: gelin arabası şovu',
};

export interface GiftMapping {
  giftName: string; // TikTok hediye adı (büyük/küçük harf duyarsız)
  action: GiftAction;
}

export type Quality = 'auto' | 'low' | 'medium' | 'high';

export interface GameConfig {
  title: string;
  likeThreshold: number; // bir kullanıcının araba kazanması için gereken beğeni
  likeUserCooldownSec: number; // aynı kullanıcı için iki araba ödülü arasındaki bekleme
  spawnIntervalMs: number; // kuyruktan iki araba eklenmesi arası minimum süre
  maxCars: number;
  running: boolean;
  speedKmh: number;
  giftMappings: GiftMapping[];
  /** Eşleşmeyen hediyeler için elmas eşikleri */
  diamondTiers: { big1: number; big2: number; big3: number };
  effects: {
    particles: boolean;
    fireworks: boolean;
    shadows: boolean;
    cameraShake: boolean;
    sound: boolean;
    music: boolean;
    labels: boolean;
    exhaust: boolean;
  };
  quality: Quality;
  /** Arka plan müziği ses seviyesi 0-100 */
  musicVolume: number;
  /** Bağlantı yokken otomatik sahte etkinlik üret */
  autoDemo: boolean;
}

export const DEFAULT_CONFIG: GameConfig = {
  title: 'DÜĞÜN KONVOYU CANLI',
  likeThreshold: 30,
  likeUserCooldownSec: 20,
  spawnIntervalMs: 1200,
  maxCars: 30,
  running: true,
  speedKmh: 50,
  giftMappings: [
    { giftName: 'Rose', action: 'rose' },
    { giftName: 'Gül', action: 'rose' },
    { giftName: 'Donut', action: 'donut' },
    { giftName: 'Rocket', action: 'rocket' },
    { giftName: 'Roket', action: 'rocket' },
    { giftName: 'TikTok', action: 'addCar' },
    { giftName: 'Finger Heart', action: 'addCar' },
    { giftName: 'Perfume', action: 'big1' },
    { giftName: 'Galaxy', action: 'big2' },
    { giftName: 'Lion', action: 'big3' },
    { giftName: 'Universe', action: 'big3' },
  ],
  diamondTiers: { big1: 100, big2: 1000, big3: 10000 },
  effects: {
    particles: true,
    fireworks: true,
    shadows: true,
    cameraShake: true,
    sound: true,
    music: true,
    labels: true,
    exhaust: true,
  },
  quality: 'auto',
  musicVolume: 45,
  autoDemo: false,
};

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error' | 'unavailable';

export interface ServerStatus {
  tiktok: { state: ConnectionState; username: string | null; message: string; adapter: string; messages?: number; lastMessageAt?: number; auto?: boolean; frames?: number; types?: Record<string, number> };
  overlays: number;
  admins: number;
}

export interface OverlayStatus {
  carCount: number;
  leader: string | null;
  totalLikes: number;
  fps: number;
  quality: string;
  queue: number;
}

/** Panel -> Oyun komutları */
export type GameCommand =
  | { cmd: 'reset' }
  | { cmd: 'spawnTestCars'; count: number }
  | { cmd: 'camera'; mode: 'auto' | 'leader' | 'tail' | 'overview' };

/** WebSocket mesajları */
export type ClientMessage =
  | { t: 'hello'; role: 'overlay' | 'admin'; key?: string }
  | { t: 'event'; event: LiveEvent }
  | { t: 'setConfig'; config: Partial<GameConfig> }
  | { t: 'command'; command: GameCommand }
  | { t: 'overlayStatus'; status: OverlayStatus }
  | { t: 'tiktokConnect'; username: string }
  | { t: 'tiktokDisconnect' };

export type ServerMessage =
  | { t: 'auth'; ok: boolean; required: boolean }
  | { t: 'eventLog'; events: LiveEvent[] }
  | { t: 'config'; config: GameConfig }
  | { t: 'event'; event: LiveEvent }
  | { t: 'command'; command: GameCommand }
  | { t: 'status'; status: ServerStatus }
  | { t: 'overlayStatus'; status: OverlayStatus };

export function mergeConfig(base: GameConfig, patch: Partial<GameConfig>): GameConfig {
  return {
    ...base,
    ...patch,
    effects: { ...base.effects, ...(patch.effects ?? {}) },
    diamondTiers: { ...base.diamondTiers, ...(patch.diamondTiers ?? {}) },
    giftMappings: patch.giftMappings ?? base.giftMappings,
  };
}

export function sanitizeUser(name: unknown): string {
  const s = String(name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24);
  return s || 'misafir';
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type LiveEventInput = DistributiveOmit<LiveEvent, 'ts' | 'source'>;
