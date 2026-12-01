// Saf (3D'den bağımsız) kural motoru: TikTok olaylarını oyun aksiyonlarına çevirir.
// Beğeni eşiği, kullanıcı bazlı bekleme süresi ve hız sınırlı ekleme kuyruğu burada.
import type { GameConfig, GiftAction, LiveEvent } from './types';

export type GameAction =
  | { type: 'addCar'; user: string; variant: 'like' | 'follow' | 'gift'; ts: number }
  | { type: 'rose'; user: string; count: number }
  | { type: 'donut'; user: string }
  | { type: 'rocket'; user: string }
  | { type: 'big'; user: string; level: 1 | 2 | 3; giftName: string }
  | { type: 'honk'; user: string };

export interface RulesHost {
  hasCar(user: string): boolean;
}

interface QueueItem { user: string; variant: 'like' | 'follow' | 'gift'; ts: number }

export class EventRules {
  totalLikes = 0;
  private userLikes = new Map<string, number>();
  private lastReward = new Map<string, number>();
  private queue: QueueItem[] = [];
  private lastSpawn = -Infinity;

  constructor(private getConfig: () => GameConfig, private host: RulesHost) {}

  get queueLength() { return this.queue.length; }

  reset() {
    this.totalLikes = 0;
    this.userLikes.clear();
    this.lastReward.clear();
    this.queue = [];
  }

  resolveGift(giftName: string, diamonds: number): GiftAction {
    const cfg = this.getConfig();
    const n = giftName.trim().toLocaleLowerCase('tr');
    const m = cfg.giftMappings.find((g) => g.giftName.trim().toLocaleLowerCase('tr') === n);
    if (m) return m.action;
    const t = cfg.diamondTiers;
    if (diamonds >= t.big3) return 'big3';
    if (diamonds >= t.big2) return 'big2';
    if (diamonds >= t.big1) return 'big1';
    return diamonds > 0 ? 'addCar' : 'none';
  }

  /** Olayı işler; anlık aksiyonları döndürür. Araba eklemeleri kuyruğa girer, tick() ile çıkar. */
  handle(ev: LiveEvent, now: number): GameAction[] {
    const cfg = this.getConfig();
    const out: GameAction[] = [];
    switch (ev.kind) {
      case 'like': {
        const c = Math.max(1, Math.min(10000, Math.floor(ev.count)));
        this.totalLikes += c;
        const acc = (this.userLikes.get(ev.user) ?? 0) + c;
        if (acc < cfg.likeThreshold) { this.userLikes.set(ev.user, acc); break; }
        const last = this.lastReward.get(ev.user) ?? -Infinity;
        if (now - last < cfg.likeUserCooldownSec * 1000) {
          // Beklemede: birikimi eşikte tut, fazlasını boşa harcama
          this.userLikes.set(ev.user, cfg.likeThreshold);
          break;
        }
        this.userLikes.set(ev.user, 0);
        this.lastReward.set(ev.user, now);
        if (this.host.hasCar(ev.user)) out.push({ type: 'honk', user: ev.user });
        else this.enqueue({ user: ev.user, variant: 'like', ts: now }, false);
        break;
      }
      case 'follow':
        if (!this.host.hasCar(ev.user)) this.enqueue({ user: ev.user, variant: 'follow', ts: now }, true);
        else out.push({ type: 'addCar', user: ev.user, variant: 'follow', ts: now }); // mevcut aracı takipçi aracına yükselt
        break;
      case 'gift': {
        const action = this.resolveGift(ev.giftName, ev.diamonds * ev.count);
        switch (action) {
          case 'none': break;
          case 'addCar':
            if (!this.host.hasCar(ev.user)) this.enqueue({ user: ev.user, variant: 'gift', ts: now }, true);
            else out.push({ type: 'honk', user: ev.user });
            break;
          case 'rose': out.push({ type: 'rose', user: ev.user, count: ev.count }); break;
          case 'donut': out.push({ type: 'donut', user: ev.user }); break;
          case 'rocket': out.push({ type: 'rocket', user: ev.user }); break;
          case 'big1': out.push({ type: 'big', user: ev.user, level: 1, giftName: ev.giftName }); break;
          case 'big2': out.push({ type: 'big', user: ev.user, level: 2, giftName: ev.giftName }); break;
          case 'big3': out.push({ type: 'big', user: ev.user, level: 3, giftName: ev.giftName }); break;
        }
        break;
      }
      case 'join':
        break;
    }
    return out;
  }

  private enqueue(item: QueueItem, priority: boolean) {
    const cfg = this.getConfig();
    const existing = this.queue.findIndex((q) => q.user === item.user);
    if (existing >= 0) {
      if (priority) { this.queue.splice(existing, 1); } else return;
    }
    if (priority) this.queue.unshift(item);
    else {
      if (this.queue.length >= Math.max(5, cfg.maxCars)) return; // taşma: fazla istekleri at
      this.queue.push(item);
    }
  }

  /** Hız sınırlı olarak kuyruktan araba ekleme aksiyonu üretir */
  tick(now: number): GameAction[] {
    const cfg = this.getConfig();
    if (!this.queue.length || now - this.lastSpawn < cfg.spawnIntervalMs) return [];
    const item = this.queue.shift()!;
    this.lastSpawn = now;
    if (this.host.hasCar(item.user)) return [];
    return [{ type: 'addCar', user: item.user, variant: item.variant, ts: item.ts }];
  }
}
