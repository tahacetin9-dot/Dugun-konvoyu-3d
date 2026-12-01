// Oyun motoru: sahne, döngü, kamera, kalite yönetimi ve TikTok olaylarının oyun aksiyonlarına uygulanması.
import * as THREE from 'three';
import { CarFactory } from './cars/CarFactory';
import { Car, type CarVariant } from './cars/Car';
import { LIKE_MODEL_WEIGHTS, PAINTS, pickWeighted, type CarModelId } from './cars/carModels';
import { Convoy, SPACING } from './Convoy';
import { World } from './World';
import { Effects } from './effects/Effects';
import { Sfx } from './Sfx';
import { emojiTexture } from './effects/textures';
import { EventRules, type GameAction } from '../../shared/rules';
import { DEFAULT_CONFIG, type GameCommand, type GameConfig, type LiveEvent, type OverlayStatus } from '../../shared/types';

export interface FeedItem { id: number; icon: string; text: string; user: string; kind: 'join' | 'gift' | 'follow' | 'info'; ts: number }
export interface HudState {
  carCount: number;
  maxCars: number;
  leader: string | null;
  totalLikes: number;
  joins: FeedItem[];
  gifts: FeedItem[];
  queue: number;
  fps: number;
  quality: string;
  running: boolean;
  boost: boolean;
}
export interface Banner { id: number; title: string; sub: string; level: number }

type QualityLevel = 'low' | 'medium' | 'high';
const ease = (t: number) => t * t * (3 - 2 * t);
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));

let FEED_ID = 1;

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(48, 9 / 16, 0.5, 1200);
  readonly factory = new CarFactory();
  readonly world: World;
  readonly convoy = new Convoy();
  readonly fx: Effects;
  readonly sfx = new Sfx();
  readonly rules: EventRules;
  config: GameConfig = DEFAULT_CONFIG;

  private timer = new THREE.Timer();
  private raf = 0;
  private time = 0;
  private speed = 0; // m/s
  private boostTime = 0;
  private resizeObs: ResizeObserver;
  private qualityLevel: QualityLevel = isMobile ? 'medium' : 'high';
  private fpsAcc = 0; private fpsFrames = 0; private fps = 60; private lowFpsStreak = 0;
  private hudTimer = 0;
  private camFocusZ = 20; private camFocusX = 0;
  private focusCar: Car | null = null; private focusUntil = 0;
  private camMode: 'auto' | 'leader' | 'tail' | 'overview' = 'auto';
  private camPos = new THREE.Vector3(0, 9, 30);
  private camLook = new THREE.Vector3(0, 0, 0);
  private joins: FeedItem[] = [];
  private gifts: FeedItem[] = [];
  private disposed = false;
  private hostCar: Car | null = null;

  onHud: ((h: HudState) => void) | null = null;
  onBanner: ((b: Banner) => void) | null = null;
  onStatus: ((s: OverlayStatus) => void) | null = null;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: !isMobile || window.devicePixelRatio < 2, powerPreference: 'high-performance', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.world = new World(this.scene, this.renderer);
    this.fx = new Effects(this.world.showLights);
    this.fx.onFirework = () => this.sfx.firework(0);
    this.scene.add(this.convoy.group, this.fx.group);
    this.rules = new EventRules(() => this.config, { hasCar: (u) => this.convoy.has(u) });
    this.convoy.onLeaderChange = () => this.pushHud();

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.applyQuality();
    this.resize();
    this.spawnHosts();
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false);
    this.loop();
  }

  private onContextLost = (e: Event) => { e.preventDefault(); console.warn('WebGL bağlamı kayboldu'); };

  // ---------- kurulum ----------
  private spawnHosts() {
    this.hostCar = this.mk('groom', 0x0c0d10, null, '🤵 Damat', 'host', { shadows: true });
    this.convoy.insert(this.hostCar, 0, false);
    this.hostCar.z = 0;
    // boş görünmemesi için birkaç konvoy aracı (gerçek oyuncu değil)
    const starters: [CarModelId, number, string][] = [['hatch', 0xf4f5f7, 'Konvoy'], ['msedan', 0x1d4fd8, 'Konvoy'], ['csedan', 0xa9adb3, 'Konvoy']];
    starters.forEach(([m, col, name], i) => {
      const c = this.mk(m, col, null, name, 'host');
      this.convoy.insert(c, i + 1, false);
      [c.x, c.z] = this.convoy.slot(i + 1);
    });
  }

  setConfig(cfg: GameConfig) {
    const qChanged = cfg.quality !== this.config.quality || cfg.effects.shadows !== this.config.effects.shadows;
    this.config = cfg;
    this.sfx.enabled = cfg.effects.sound;
    this.sfx.setMusic(cfg.effects.music !== false, (cfg.musicVolume ?? 45) / 100);
    this.fx.enabled.particles = cfg.effects.particles;
    this.fx.enabled.fireworks = cfg.effects.fireworks;
    for (const c of this.convoy.cars) c.setLabelVisible(cfg.effects.labels);
    if (cfg.quality !== 'auto') this.qualityLevel = cfg.quality;
    if (qChanged) this.applyQuality();
    this.enforceMax();
    this.pushHud();
  }

  private applyQuality() {
    const q = this.qualityLevel;
    const dpr = window.devicePixelRatio || 1;
    const pr = q === 'high' ? Math.min(dpr, 2) : q === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 1);
    this.renderer.setPixelRatio(pr);
    const shadows = this.config.effects.shadows && q !== 'low';
    this.renderer.shadowMap.enabled = shadows;
    this.world.setShadowQuality(shadows ? (q === 'high' ? 2048 : 1024) : 0);
    this.factory.setPhysicalPaint(q === 'high'); // iPhone'da ağır clearcoat shader'ı yalnızca yüksek kalitede
    this.fx.setLimits(q === 'high' ? 1 : q === 'medium' ? 0.7 : 0.4);
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && 'needsUpdate' in m) m.needsUpdate = true; });
    this.resize();
    if (q === 'high' && !this.factory.real) {
      void this.factory.loadReal(new URL('./models/concept-car.glb', document.baseURI).href).then((ok) => { if (ok && !this.disposed) { this.rebuildCars(); this.pushHud(); } });
    }
    this.rebuildCars();
  }

  private resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const ph = h * this.renderer.getPixelRatio();
    this.fx.smoke.setScale(ph, this.camera.fov);
    this.fx.glow.setScale(ph, this.camera.fov);
  }

  unlockAudio() { this.sfx.unlock(); }
  get audioUnlocked() { return this.sfx.unlocked; }

  // ---------- olaylar ----------
  handleEvent(ev: LiveEvent) {
    if (this.disposed) return;
    const now = performance.now();
    const actions = this.rules.handle(ev, now);
    if (ev.kind === 'gift') this.addFeed('gift', giftIcon(ev.giftName), `${ev.giftName}${ev.count > 1 ? ' x' + ev.count : ''}`, ev.user);
    if (ev.kind === 'follow') this.addFeed('follow', '➕', 'takip etti', ev.user);
    for (const a of actions) this.perform(a);
    this.pushHud();
  }

  command(cmd: GameCommand) {
    switch (cmd.cmd) {
      case 'reset': this.reset(); break;
      case 'spawnTestCars':
        for (let i = 0; i < Math.min(40, cmd.count); i++) this.addCar(`test_${Math.floor(Math.random() * 9999)}`, 'test');
        break;
      case 'camera': this.camMode = cmd.mode; break;
    }
  }

  reset() {
    this.convoy.clear();
    this.fx.clear();
    this.rules.reset();
    this.joins = []; this.gifts = [];
    this.boostTime = 0;
    this.spawnHosts();
    this.pushHud();
  }

  private perform(a: GameAction) {
    switch (a.type) {
      case 'addCar': {
        if (a.variant === 'follow' && this.convoy.has(a.user)) { this.promoteFollower(a.user); break; }
        this.addCar(a.user, a.variant);
        break;
      }
      case 'honk': {
        const c = this.convoy.find(a.user);
        if (c) { c.flash = 1.2; this.sfx.honk(); this.fx.floatEmoji('❤️', c.root.position.x, 3, c.root.position.z, { follow: c.root, vy: 1.5, s: 1.1 }); }
        break;
      }
      case 'rose': this.rose(a.user); break;
      case 'donut': this.donut(a.user); break;
      case 'rocket': this.rocket(a.user); break;
      case 'big': this.big(a.user, a.level, a.giftName); break;
    }
  }

  private addFeed(kind: FeedItem['kind'], icon: string, text: string, user: string) {
    const item = { id: FEED_ID++, icon, text, user, kind, ts: Date.now() };
    if (kind === 'gift') { this.gifts = [item, ...this.gifts].slice(0, 6); }
    else { this.joins = [item, ...this.joins].slice(0, 10); }
  }

  private enforceMax(protect?: Car) {
    const max = Math.max(1, this.config.maxCars);
    while (this.convoy.cars.length > max) {
      // en arkadaki, korumasız (gelin/damat/yeni araç olmayan) aracı çıkar
      let victim: Car | null = null;
      for (let i = this.convoy.cars.length - 1; i > 0; i--) {
        const c = this.convoy.cars[i];
        if (c !== protect && c.variant !== 'bride' && c !== this.hostCar) { victim = c; break; }
      }
      if (!victim) break;
      this.convoy.remove(victim);
    }
  }

  // ---------- araç üretimi: bilgisayarda (Yüksek kalite) gerçekçi GLB, diğerlerinde prosedürel ----------
  private useReal() { return this.qualityLevel === 'high' && !!this.factory.real; }
  private realOn = false;

  private mk(style: CarModelId, color: number, user: string | null, name: string, variant: CarVariant, opts: Car['buildOpts'] = {}): Car {
    const real = this.useReal();
    const o = { ...opts };
    if (real) o.rimColor ??= RIM_BY_STYLE[style] ?? 0x2a2c30;
    const car = new Car(this.factory, real ? 'real' : style, color, user, name, variant, o);
    car.styleId = style;
    car.buildOpts = opts;
    if (real && variant === 'bride') {
      // gerçek modelde gelin süsü: kaputta fiyonk, bagajda çiçek
      for (const [emoji, z, y, sc] of [['🎀', -1.35, 1.05, 0.9], ['💐', 1.45, 1.15, 0.8], ['💍', -0.2, 1.55, 0.6]] as const) {
        const sp = new THREE.Sprite(decoMat(emoji));
        sp.position.set(0, y, z);
        sp.scale.setScalar(sc);
        car.body.add(sp);
      }
    }
    return car;
  }

  /** Kalite değişince (gerçek <-> prosedürel) tüm araçları aynı yerlerinde yeniden oluştur */
  private rebuildCars() {
    const real = this.useReal();
    if (real === this.realOn) return;
    this.realOn = real;
    for (const old of [...this.convoy.cars]) {
      const n = this.mk(old.styleId, old.color, old.user, old.displayName, old.variant, old.buildOpts);
      n.setLabel(old.displayName, old.labelStyle);
      n.setLabelVisible(this.config.effects.labels);
      this.convoy.replace(old, n);
      if (old === this.hostCar) this.hostCar = n;
      if (old === this.focusCar) this.focusCar = n;
    }
  }

  private createCar(user: string, variant: CarVariant): Car {
    let model: CarModelId; let color: number; let finish: 'metallic' | 'pearl' | 'matte' = 'metallic'; let underglow: number | undefined;
    if (variant === 'follow') { model = Math.random() < 0.5 ? 'amg' : 'mcoupe'; color = 0x5b21b6; finish = 'pearl'; underglow = 0xa855f7; }
    else if (variant === 'gift') { model = 'modified'; color = PAINTS[Math.floor(Math.random() * PAINTS.length)]; underglow = [0x00e5ff, 0xff2bd6, 0x39ff14][Math.floor(Math.random() * 3)]; finish = Math.random() < 0.4 ? 'matte' : 'metallic'; }
    else { model = pickWeighted(LIKE_MODEL_WEIGHTS); color = PAINTS[Math.floor(Math.random() * PAINTS.length)]; }
    const car = this.mk(model, color, user, '@' + user, variant, { finish, underglow });
    car.setLabelVisible(this.config.effects.labels);
    return car;
  }

  addCar(user: string, variant: CarVariant, index?: number): Car | null {
    const existing = this.convoy.find(user);
    if (existing) return existing;
    const car = this.createCar(user, variant);
    const idx = index ?? (variant === 'follow' ? 1 : this.convoy.cars.length);
    this.convoy.insert(car, idx);
    this.enforceMax(car);
    this.addFeed(variant === 'follow' ? 'follow' : 'join', variant === 'follow' ? '💜' : variant === 'gift' ? '🎁' : '🚗', variant === 'follow' ? 'özel araçla liderin arkasında' : 'konvoya katıldı', user);
    this.sfx.horn(0.12);
    return car;
  }

  private promoteFollower(user: string) {
    const c = this.convoy.find(user);
    if (!c) return;
    c.setLabel(c.displayName, 'follower');
    this.convoy.moveTo(c, 1);
  }

  private ensureCar(user: string, variant: CarVariant = 'gift') {
    return this.convoy.find(user) ?? this.addCar(user, variant);
  }

  private focus(car: Car, seconds: number) { this.focusCar = car; this.focusUntil = this.time + seconds; }

  // ---------- GÜL: en öne geç ----------
  private rose(user: string) {
    const car = this.ensureCar(user);
    if (!car) return;
    this.convoy.moveTo(car, 0);
    this.relabelLeader();
    this.sfx.chime();
    this.sfx.rev();
    this.focus(car, 5);
    const p = car.root.position;
    for (let i = 0; i < 6; i++) this.fx.floatEmoji('🌹', p.x + (Math.random() - 0.5) * 3, 2 + Math.random() * 2, p.z, { follow: car.root, vy: 1.6 + Math.random(), spin: (Math.random() - 0.5) * 2, life: 2.8, s: 1.3 });
    this.fx.petals(p.x, 2.5, p.z, 60);
    car.addAnim({ t: 0, dur: 3, update: (c, t) => {
      if (Math.random() < 0.6) this.fx.petals(c.root.position.x, 2.2, c.root.position.z, 2);
      c.olift = Math.sin(t * Math.PI) * 0.05;
    } });
    this.onBanner?.({ id: FEED_ID++, title: `🌹 @${user}`, sub: 'gül gönderdi ve konvoyun LİDERİ oldu!', level: 0 });
  }

  private relabelLeader() {
    this.convoy.cars.forEach((c, i) => {
      if (!c.user) return;
      const style = i === 0 ? 'leader' : c.variant === 'follow' ? 'follower' : c.variant === 'gift' ? 'gift' : c.variant === 'bride' ? 'bride' : 'normal';
      c.setLabel(i === 0 ? `👑 @${c.user}` : c.variant === 'bride' ? c.displayName : `@${c.user}`, style);
    });
  }

  // ---------- DONUT: dans ----------
  private donut(user: string) {
    const car = this.ensureCar(user);
    if (!car) return;
    this.focus(car, 4.5);
    this.sfx.skid(2.5);
    this.sfx.hornMelody(1);
    this.fx.floatEmoji('🍩', car.root.position.x, 4, car.root.position.z, { follow: car.root, vy: 0.8, spin: 3, life: 3, s: 1.8 });
    car.addAnim({
      t: 0, dur: 3.6,
      update: (c, t) => {
        const e = ease(t);
        c.oyaw = e * Math.PI * 4;
        c.olift = Math.abs(Math.sin(t * Math.PI * 8)) * 0.35 * (1 - t);
        c.oroll = Math.sin(t * Math.PI * 10) * 0.06;
        c.opitch = Math.sin(t * Math.PI * 8 + 1) * 0.05;
        const p = c.root.position;
        this.fx.ring(p.x, p.z, this.time);
        if (Math.random() < 0.5) {
          this.fx.emitSmoke({ x: p.x + (Math.random() - 0.5) * 2, y: 0.3, z: p.z + (Math.random() - 0.5) * 3, vy: 0.8, spread: 1, life: 1.6, size: 1.5, sizeEnd: 4, color: 0xdddddd, alpha: 0.45, scroll: true });
        }
        if (Math.random() < 0.7) this.fx.addSkid(p.x + Math.cos(c.root.rotation.y) * 1.2, p.z + Math.sin(c.root.rotation.y) * 1.2, c.root.rotation.y);
      },
    });
    this.onBanner?.({ id: FEED_ID++, title: `🍩 @${user}`, sub: 'DANS ŞOVU başladı!', level: 0 });
  }

  // ---------- ROKET: kontrollü çarpışma ----------
  private rocket(user: string) {
    let a = this.ensureCar(user);
    if (!a) return;
    if (this.convoy.cars.length < 2) this.addCar(`misafir_${Math.floor(Math.random() * 999)}`, 'like');
    let ia = this.convoy.cars.indexOf(a);
    if (ia === 0) { this.convoy.moveTo(a, 1); ia = 1; }
    const b = this.convoy.cars[ia - 1];
    const c3 = this.convoy.cars[ia + 1]; // varsa üçüncü araç da sarsılır
    if (!b) return;
    this.focus(b, 5);
    const gap = Math.max(0.5, SPACING - (a.length + b.length) / 2 + 0.2);
    const dx = (b.targetX - a.targetX) * 0.55;
    // roket gökyüzünden düşer
    this.fx.floatEmoji('🚀', b.root.position.x, 14, b.root.position.z, { follow: b.root, vy: -14, life: 0.75, s: 2.2, spin: 0 });
    this.sfx.rev();
    let hit = false;
    a.addAnim({
      t: 0, dur: 4.2,
      update: (c, t, ) => {
        const s = t * 4.2;
        if (s < 0.75) {
          const e = ease(s / 0.75);
          c.oz = -gap * e; c.ox = dx * e; c.opitch = 0.04 * e;
        } else {
          if (!hit) {
            hit = true;
            const p = b.root.position;
            const hx = (p.x + c.root.position.x) / 2, hz = (p.z + c.root.position.z) / 2;
            this.fx.sparks(hx, 0.8, hz, 90);
            this.fx.debris(hx, 0.8, hz, 30);
            this.fx.glow.emit({ x: hx, y: 1, z: hz, life: 0.3, size: 14, sizeEnd: 2, color: 0xffd27a, alpha: 0.9 });
            if (this.config.effects.cameraShake) this.fx.shake = 1;
            this.sfx.crash();
            b.flash = 1.5; c.flash = 1.5;
          }
          const k = s - 0.75;
          const back = Math.max(0, 1 - k / 3.2);
          c.oz = (-gap + Math.min(2.5, k * 6)) * ease(back);
          c.ox = dx * ease(back);
          c.oyaw = -0.5 * Math.sin(Math.min(1, k / 1.2) * Math.PI) * back;
          c.opitch = (-0.08 * Math.exp(-k * 4) * Math.cos(k * 18));
          if (k < 1.4 && Math.random() < 0.5) this.fx.emitSmoke({ x: c.root.position.x, y: 0.9, z: c.root.position.z - 2, vy: 1.2, spread: 0.6, life: 2, size: 1, sizeEnd: 3.5, color: 0x444444, alpha: 0.5, scroll: true });
          if (k < 1) this.fx.addSkid(c.root.position.x, c.root.position.z + 1.3, c.root.rotation.y);
        }
      },
    });
    const hitVictim = (v: Car, power: number, delay: number) => v.addAnim({
      t: 0, dur: 4.2,
      update: (c, t) => {
        const k = t * 4.2 - delay;
        if (k < 0) return;
        const decay = Math.exp(-k * 1.6);
        const ret = Math.max(0, 1 - k / 3.3);
        c.oyaw = power * 1.1 * Math.sin(Math.min(k, 1.2) / 1.2 * Math.PI * 0.5) * ease(ret);
        c.oz = -3 * power * Math.sin(Math.min(1, k / 0.8) * Math.PI * 0.5) * ease(ret);
        c.olift = 0.35 * power * Math.abs(Math.sin(k * 9)) * decay;
        c.oroll = 0.1 * power * Math.sin(k * 12) * decay;
        if (k < 1.5) {
          if (Math.random() < 0.5) this.fx.addSkid(c.root.position.x + (Math.random() - 0.5) * 1.6, c.root.position.z, c.root.rotation.y);
          if (Math.random() < 0.35) this.fx.sparks(c.root.position.x, 0.4, c.root.position.z + 2, 3);
        }
      },
    });
    hitVictim(b, 1, 0.75);
    if (c3 && c3 !== b) hitVictim(c3, -0.5, 1.1);
    this.onBanner?.({ id: FEED_ID++, title: `🚀 @${user}`, sub: 'ROKET! Konvoyda kaza anı!', level: 1 });
  }

  // ---------- BÜYÜK HEDİYELER ----------
  private big(user: string, level: 1 | 2 | 3, giftName: string) {
    const car = this.ensureCar(user, 'gift');
    if (!car) return;
    for (const c of this.convoy.cars) c.flash = 2.5 + Math.random() * 0.5;
    this.sfx.hornMelody(level);
    if (level >= 2) this.sfx.hype(level === 2 ? 8 : 14);
    this.fx.lightShow(level === 1 ? 6 : level === 2 ? 9 : 14);
    const p = car.root.position;
    this.fx.confetti(p.x, 3, p.z, 80 * level);
    if (level >= 2) {
      this.fx.fireworks(level === 2 ? 8 : 14, level === 2 ? 2.2 : 4);
      this.boostTime = level === 2 ? 7 : 10;
      for (let i = 0; i < 3; i++) this.fx.launchShell(true);
      this.sfx.rev();
    }
    if (level === 3) {
      let bride = this.convoy.cars.find((c) => c.variant === 'bride');
      if (!bride) {
        bride = this.mk('bride', 0xf7f7f5, null, '👰 Gelin Arabası', 'bride', { finish: 'pearl' });
        bride.setLabelVisible(this.config.effects.labels);
        this.convoy.insert(bride, 1, false);
        // ışık patlamasıyla liderin hemen yanında "ortaya çıkar"
        const [sx, sz] = this.convoy.slot(1);
        bride.x = sx * 2.4; bride.z = sz + 6; bride.vz = -4;
        this.fx.confetti(bride.x, 2, bride.z, 160);
        this.fx.glow.emit({ x: bride.x, y: 1.2, z: bride.z, life: 0.6, size: 26, sizeEnd: 4, color: 0xfff1f7, alpha: 1 });
        bride.addAnim({ t: 0, dur: 1.2, update: (c, t) => { c.olift = (1 - ease(t)) * 1.2; c.oyaw = (1 - ease(t)) * Math.PI * 2; } });
        this.enforceMax(bride);
      } else {
        this.convoy.moveTo(bride, 1);
      }
      bride.setLabel(`👰 Gelin Arabası • @${user}`, 'bride');
      this.focus(bride, 8);
      const br = bride;
      br.addAnim({ t: 0, dur: 12, update: (c) => {
        if (Math.random() < 0.08) this.fx.floatEmoji(Math.random() < 0.5 ? '❤️' : '💍', c.root.position.x + (Math.random() - 0.5) * 3, 3, c.root.position.z, { follow: c.root, vy: 1.5, life: 2.4, s: 1 });
        if (Math.random() < 0.4) this.fx.petals(c.root.position.x, 2, c.root.position.z, 1);
      } });
      this.camMode = this.camMode === 'auto' ? 'auto' : this.camMode;
    } else {
      this.focus(car, 5);
    }
    const subs = { 1: 'KORNA ve IŞIK ŞOVU!', 2: 'HAVAİ FİŞEK! Konvoy HIZLANIYOR!', 3: 'GELİN ARABASI GELDİ! Büyük düğün şovu!' };
    this.onBanner?.({ id: FEED_ID++, title: `🎉 @${user} • ${giftName}`, sub: subs[level], level });
  }

  // ---------- döngü ----------
  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    this.timer.update();
    const dt = Math.min(0.05, this.timer.getDelta());
    this.time += dt;
    this.step(dt);
    this.renderer.render(this.scene, this.camera);
    this.measure(dt);
  };

  private step(dt: number) {
    const now = performance.now();
    for (const a of this.rules.tick(now)) this.perform(a);

    const base = this.config.running ? this.config.speedKmh / 3.6 : 0;
    if (this.boostTime > 0) this.boostTime -= dt;
    const target = base * (this.boostTime > 0 ? 2.3 : 1);
    this.speed += (target - this.speed) * Math.min(1, dt * (target > this.speed ? 0.8 : 1.2));

    this.convoy.update(dt, this.speed, this.time, this.camera.position);
    // egzoz dumanı + hızlanma alevi
    const q = this.qualityLevel;
    if (this.config.effects.exhaust && this.config.effects.particles) {
      const rate = q === 'high' ? 0.12 : q === 'medium' ? 0.22 : 0.45;
      const tmp = _v;
      for (const c of this.convoy.cars) {
        c.exhaustTimer -= dt;
        if (c.exhaustTimer > 0) continue;
        c.exhaustTimer = rate * (0.7 + Math.random() * 0.6);
        const ex = c.exhaustLocal[Math.floor(Math.random() * c.exhaustLocal.length)];
        tmp.copy(ex).applyMatrix4(c.root.matrixWorld);
        if (this.boostTime > 0) {
          this.fx.emitGlow({ x: tmp.x, y: tmp.y, z: tmp.z, vz: 6, spread: 0.3, life: 0.25, size: 0.6, sizeEnd: 0.1, color: Math.random() < 0.5 ? 0xff7a1a : 0x4aa8ff });
        }
        this.fx.emitSmoke({ x: tmp.x, y: tmp.y, z: tmp.z, vz: 1.5, vy: 0.35, spread: 0.15, life: 1.3, size: 0.25, sizeEnd: 1.4, color: 0xc9c9c9, alpha: 0.22, scroll: true });
      }
    }
    this.fx.centerZ = this.camFocusZ;
    this.fx.update(dt, this.speed, this.time);
    this.world.update(dt, this.speed, this.camFocusZ - 8);
    this.updateCamera(dt);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) { this.hudTimer = 0.5; this.pushHud(); }
  }

  private updateCamera(dt: number) {
    if (this.cameraOverride) { this.camera.position.copy(this.cameraOverride.pos); this.camera.lookAt(this.cameraOverride.look); return; }
    const tail = this.convoy.tailZ;
    let fz: number, fx = 0, dist = 15, height = 8.5, look = 14;
    if (this.focusCar && this.time < this.focusUntil && !this.focusCar.leaving && this.convoy.cars.includes(this.focusCar)) {
      fz = this.focusCar.root.position.z + 3; fx = this.focusCar.root.position.x * 0.5;
      dist = 10.5; height = 5.2; look = 8;
    } else {
      this.focusCar = null;
      switch (this.camMode) {
        case 'leader': fz = 6; break;
        case 'tail': fz = tail - 4; break;
        case 'overview': fz = tail * 0.55; dist = 26 + tail * 0.1; height = 22 + tail * 0.12; look = 4; break;
        default: {
          // tüm konvoyu yavaşça tarayan sinematik kamera
          const k = 0.5 - 0.5 * Math.cos((this.time / 40) * Math.PI * 2);
          fz = Math.max(4, Math.min(tail - 2, 4 + k * Math.max(0, tail - 18)));
          if (this.convoy.cars.length > 14) { height = 11; dist = 18; }
        }
      }
    }
    if (this.boostTime > 0) { dist += 3; height -= 1.5; }
    const s = Math.min(1, dt * 1.6);
    this.camFocusZ += (fz - this.camFocusZ) * s;
    this.camFocusX += (fx - this.camFocusX) * s;
    const sway = Math.sin(this.time * 0.23) * 2.5;
    this.camPos.lerp(_v.set(this.camFocusX + sway, height, this.camFocusZ + dist), Math.min(1, dt * 1.8));
    this.camLook.lerp(_v.set(this.camFocusX * 0.6, 1, this.camFocusZ - look), Math.min(1, dt * 2.5));
    this.camera.position.copy(this.camPos);
    if (this.fx.shake > 0) {
      const a = this.fx.shake * this.fx.shake * 0.45;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
    }
    this.camera.lookAt(this.camLook);
    const fov = this.boostTime > 0 ? 56 : 48;
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * dt * 2; this.camera.updateProjectionMatrix(); }
  }

  private measure(dt: number) {
    this.fpsAcc += dt; this.fpsFrames++;
    if (this.fpsAcc >= 2) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0; this.fpsFrames = 0;
      if (this.config.quality === 'auto' && !document.hidden) {
        if (this.fps < 40) this.lowFpsStreak++; else this.lowFpsStreak = 0;
        if (this.lowFpsStreak >= 2 && this.qualityLevel !== 'low') {
          this.qualityLevel = this.qualityLevel === 'high' ? 'medium' : 'low';
          this.lowFpsStreak = 0;
          console.info('[kalite] FPS düşük, kalite düşürüldü:', this.qualityLevel);
          this.applyQuality();
        }
      }
    }
  }

  private pushHud() {
    const leader = this.convoy.leader;
    const h: HudState = {
      carCount: this.convoy.cars.length,
      maxCars: this.config.maxCars,
      leader: leader ? (leader.user ? '@' + leader.user : leader.displayName) : null,
      totalLikes: this.rules.totalLikes,
      joins: this.joins,
      gifts: this.gifts,
      queue: this.rules.queueLength,
      fps: Math.round(this.fps),
      quality: this.config.quality === 'auto' ? `oto (${this.qualityLevel})` : this.qualityLevel,
      running: this.config.running,
      boost: this.boostTime > 0,
    };
    this.onHud?.(h);
    this.onStatus?.({ carCount: h.carCount, leader: h.leader, totalLikes: h.totalLikes, fps: h.fps, quality: h.quality, queue: h.queue });
  }

  /** Teşhis: tek aracı yakından göster (?showroom=1 ile kullanılır) */
  cameraOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  debugShowroom(model: CarModelId | 'real', angleDeg = 35, dist = 7.5) {
    this.convoy.clear();
    this.config = { ...this.config, running: false };
    const c = new Car(this.factory, model, model === 'bride' ? 0xf7f7f5 : 0x9b0d16, 'showroom', model, model === 'bride' ? 'bride' : 'like', { underglow: model === 'modified' ? 0x00e5ff : undefined, finish: model === 'bride' ? 'pearl' : 'metallic' });
    this.convoy.insert(c, 0, false);
    c.x = 0; c.z = 0; c.setLabelVisible(false);
    const a = THREE.MathUtils.degToRad(angleDeg);
    this.cameraOverride = { pos: new THREE.Vector3(Math.sin(a) * dist, 1.9, Math.cos(a) * dist), look: new THREE.Vector3(0, 0.7, 0) };
  }

  /** Test: simülasyonu sabit adımlarla ilerlet (yavaş yazılımsal GPU'da gerçek zamanı taklit etmek için) */
  advance(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 60) { this.time += 1 / 60; this.step(1 / 60); }
  }

  /** Test/teşhis için */
  debugInfo() {
    const info = this.renderer.info;
    return { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, cars: this.convoy.cars.length, leaving: this.convoy.leaving.length, fps: this.fps, quality: this.qualityLevel };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.convoy.dispose();
    this.fx.dispose();
    this.world.dispose();
    this.factory.dispose();
    this.sfx.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

const _v = new THREE.Vector3();
const RIM_BY_STYLE: Partial<Record<CarModelId, number>> = {
  hatch: 0x2b2d31, msedan: 0x1d1f22, mcoupe: 0xb8a36a, csedan: 0xc9ccd1, amg: 0x1d1f22, rs: 0x3a3d42, modified: 0xffb400, bride: 0xd8dade, groom: 0x8a8d92,
};
const decoMats = new Map<string, THREE.SpriteMaterial>();
function decoMat(emoji: string) {
  let m = decoMats.get(emoji);
  if (!m) { m = new THREE.SpriteMaterial({ map: emojiTexture(emoji), transparent: true, depthWrite: false }); decoMats.set(emoji, m); }
  return m;
}

export function giftIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes('rose') || n.includes('gül')) return '🌹';
  if (n.includes('donut')) return '🍩';
  if (n.includes('rocket') || n.includes('roket')) return '🚀';
  if (n.includes('lion') || n.includes('aslan')) return '🦁';
  if (n.includes('galaxy')) return '🌌';
  if (n.includes('universe')) return '🪐';
  if (n.includes('perfume')) return '🧴';
  if (n.includes('heart')) return '🫶';
  return '🎁';
}
