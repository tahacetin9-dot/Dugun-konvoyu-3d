// ÜÇÜNCÜ TARAF ADAPTÖR — RESMİ DEĞİLDİR.
// TikTok, LIVE hediye/beğeni olaylarını genel kullanıma açık resmi bir API ile sunmaz.
// Bu adaptör topluluk tarafından geliştirilen "tiktok-live-connector" (MIT) paketini kullanır.
// Paket TikTok'un web istemcisinin kullandığı iç protokolü taklit eder; TikTok değişiklik yaptığında
// bozulabilir ve kullanımı TikTok kullanım koşullarına tabidir. Sadece yayıncının KULLANICI ADI gerekir,
// şifre ya da oturum çerezi istenmez/saklanmaz.
import type { ConnectionState, LiveEvent } from '../../shared/types';
import { sanitizeUser } from '../../shared/types';
import type { LiveAdapter } from './LiveAdapter';

/* eslint-disable @typescript-eslint/no-explicit-any */
export class TikTokLiveConnectorAdapter implements LiveAdapter {
  readonly name = 'tiktok-live-connector (üçüncü taraf, resmi değil)';
  private conn: any = null;
  private eventCb: (e: LiveEvent) => void = () => {};
  private stateCb: (s: ConnectionState, m: string) => void = () => {};
  private rawCb: (kind: string) => void = () => {};
  onRaw(cb: (kind: string) => void) { this.rawCb = cb; }
  private wantConnected = false;
  private retryTimer: NodeJS.Timeout | null = null;
  private retries = 0;

  onEvent(cb: (e: LiveEvent) => void) { this.eventCb = cb; }
  onState(cb: (s: ConnectionState, m: string) => void) { this.stateCb = cb; }

  static async isAvailable(): Promise<boolean> {
    try { await import('tiktok-live-connector'); return true; } catch { return false; }
  }

  async connect(username: string): Promise<void> {
    await this.disconnect();
    this.wantConnected = true;
    this.retries = 0;
    await this.open(username.replace(/^@/, '').trim());
  }

  private async open(username: string) {
    let lib: any;
    try {
      lib = await import('tiktok-live-connector');
    } catch {
      this.stateCb('unavailable', '"tiktok-live-connector" paketi kurulu değil (npm i tiktok-live-connector). Simülasyon modu aktif.');
      return;
    }
    const Ctor = lib.TikTokLiveConnection ?? lib.WebcastPushConnection;
    const E = lib.WebcastEvent ?? {};
    // enableExtendedGiftInfo kapalı: Euler'in ücretli (Business) imzalı hediye listesi isteğini tetikler.
    // Hediye adı ve elmas değeri zaten her hediye olayının giftDetails alanında gelir.
    const opts: Record<string, unknown> = { enableExtendedGiftInfo: false, processInitialData: false };
    // İsteğe bağlı: bulut sunucularda imza servisi anahtarı gerekebilir (Euler Stream). Yalnızca ortam değişkeninden okunur.
    // "yok", "-" gibi yer tutucular yok sayılır; gerçek anahtarlar uzundur.
    const sign = (process.env.TIKTOK_SIGN_API_KEY ?? '').trim();
    if (sign.length >= 16) opts.signApiKey = sign;
    const conn = new Ctor(username, opts);
    this.conn = conn;
    const now = () => Date.now();
    const userOf = (d: any) => sanitizeUser(d?.user?.uniqueId ?? d?.uniqueId ?? d?.user?.nickname ?? d?.nickname);

    // her çözülmüş TikTok mesajında sayaç (olay gelmiyorsa sorun bağlantıda mı anlamak için)
    conn.on('decodedData', (method: unknown) => this.rawCb(String(method ?? '?').replace(/^Webcast/, '').replace(/Message$/, '')));
    conn.on('websocketData', () => this.rawCb('frame'));
    conn.on(E.LIKE ?? 'like', (d: any) => {
      this.eventCb({ kind: 'like', user: userOf(d), count: Number(d?.likeCount ?? 1) || 1, ts: now(), source: 'tiktok' });
    });
    conn.on(E.FOLLOW ?? 'follow', (d: any) => {
      this.eventCb({ kind: 'follow', user: userOf(d), ts: now(), source: 'tiktok' });
    });
    conn.on(E.MEMBER ?? 'member', (d: any) => {
      this.eventCb({ kind: 'join', user: userOf(d), ts: now(), source: 'tiktok' });
    });
    conn.on(E.GIFT ?? 'gift', (d: any) => {
      const details = d?.giftDetails ?? d?.extendedGiftInfo ?? {};
      const giftType = details.giftType ?? d?.giftType;
      if (giftType === 1 && !d?.repeatEnd) return; // seri devam ediyor: bitişini bekle
      this.eventCb({
        kind: 'gift',
        user: userOf(d),
        giftName: String(details.giftName ?? details.name ?? d?.giftName ?? `Gift#${d?.giftId}`),
        diamonds: Number(details.diamondCount ?? details.diamond_count ?? d?.diamondCount ?? 0) || 0,
        count: Math.max(1, Number(d?.repeatCount ?? 1) || 1),
        ts: now(),
        source: 'tiktok',
      });
    });
    const onLost = (why: string) => {
      if (this.conn !== conn) return;
      this.conn = null;
      if (!this.wantConnected) return;
      this.retries++;
      const delay = Math.min(60000, 3000 * 2 ** Math.min(this.retries, 4));
      this.stateCb('error', `${why} — ${Math.round(delay / 1000)} sn sonra tekrar denenecek. Bu sırada simülasyon çalışır.`);
      this.retryTimer = setTimeout(() => { if (this.wantConnected) this.open(username); }, delay);
    };
    conn.on(E.DISCONNECTED ?? 'disconnected', () => onLost('Bağlantı koptu'));
    conn.on(E.STREAM_END ?? 'streamEnd', () => onLost('Yayın sona erdi'));
    conn.on('error', (err: any) => console.warn('[tiktok] hata:', err?.message ?? err));

    this.stateCb('connecting', `@${username} yayınına bağlanılıyor…`);
    try {
      const state = await conn.connect();
      this.retries = 0;
      this.stateCb('connected', `@${username} bağlandı (oda ${state?.roomId ?? '?'})`);
    } catch (err: any) {
      onLost(`Bağlanılamadı: ${err?.message ?? err} (kullanıcı şu an canlı yayında olmayabilir)`);
    }
  }

  async disconnect(): Promise<void> {
    this.wantConnected = false;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const c = this.conn;
    this.conn = null;
    if (c) { try { c.removeAllListeners?.(); await c.disconnect?.(); } catch { /* yoksay */ } }
    this.stateCb('disconnected', 'Bağlı değil — simülasyon modu');
  }
}
