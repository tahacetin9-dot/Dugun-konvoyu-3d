import * as THREE from 'three';
import type { CarFactory, PartKey } from './CarFactory';
import type { CarModelId } from './carModels';
import { blobShadowTexture, glowTexture, labelTexture, type LabelStyle } from '../effects/textures';

export type CarVariant = 'like' | 'follow' | 'gift' | 'host' | 'bride' | 'test';

export interface CarAnim {
  t: number;
  dur: number;
  update(car: Car, t: number, dt: number): void;
  end?(car: Car): void;
}

let NEXT_ID = 1;
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let blobMat: THREE.MeshBasicMaterial | null = null;
const glowMats = new Map<number, THREE.SpriteMaterial>();
function glowMat(color: number) {
  let m = glowMats.get(color);
  if (!m) {
    m = new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    glowMats.set(color, m);
  }
  return m;
}
const underglowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

export class Car {
  readonly id = NEXT_ID++;
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly wheels: { hub: THREE.Group; spin: THREE.Group; front: boolean }[] = [];
  readonly length: number;
  readonly width: number;
  label: THREE.Sprite | null = null;
  private labelTex: THREE.Texture | null = null;
  private labelMat: THREE.SpriteMaterial | null = null;
  labelStyle: LabelStyle = 'normal';
  readonly headGlows: THREE.Sprite[] = [];
  underglow: THREE.Mesh | null = null;
  private underglowMat: THREE.MeshBasicMaterial | null = null;
  readonly exhaustLocal: THREE.Vector3[];
  readonly labelHeight: number;
  readonly wheelR: number;

  // kinematik (yol/koşu bandı çerçevesinde)
  x = 0; z = 0; vx = 0; vz = 0;
  yaw = 0;
  targetX = 0; targetZ = 0;
  // animasyon katmanı
  ox = 0; oz = 0; oyaw = 0; oroll = 0; opitch = 0; olift = 0;
  anims: CarAnim[] = [];
  leaving = false;
  joinedAt = performance.now();
  flash = 0; // far selektörü
  exhaustTimer = Math.random();
  wheelAngle = 0;
  boostFlames = 0;
  /** yeniden oluşturma için: istenen tarz ve seçenekler */
  styleId: CarModelId = 'csedan';
  buildOpts: { finish?: 'metallic' | 'pearl' | 'matte'; underglow?: number; shadows?: boolean; rimColor?: number } = {};

  constructor(
    factory: CarFactory,
    readonly model: CarModelId | 'real',
    readonly color: number,
    public user: string | null,
    public displayName: string,
    public variant: CarVariant,
    opts: { finish?: 'metallic' | 'pearl' | 'matte'; underglow?: number; shadows?: boolean; rimColor?: number } = {},
  ) {
    const t = factory.template(model);
    const s = t.style;
    this.length = s.length;
    this.width = s.width;
    this.labelHeight = t.labelHeight;
    this.wheelR = s.wheelR;
    this.exhaustLocal = t.exhaustPositions;
    this.root.add(this.body);

    const matFor = (k: string): THREE.Material => {
      const special = model === 'real' ? factory.realMaterial(k) : null;
      if (special) return special;
      if (k === 'rim') return factory.rimMat(opts.rimColor ?? s.rimColor);
      switch (k as PartKey) {
        case 'paint': return factory.paint(color, opts.finish);
        case 'accent': return factory.accent(s.accent ?? opts.underglow ?? s.underglow ?? 0xff2d55);
        case 'caliper': return factory.caliperMat(s.caliperColor);
        default: return (factory.materials as unknown as Record<string, THREE.Material>)[k] ?? factory.materials.trim;
      }
    };
    for (const [k, geo] of Object.entries(t.parts) as [string, THREE.BufferGeometry][]) {
      const m = new THREE.Mesh(geo, matFor(k));
      m.castShadow = k === 'paint' || k === 'glass' || k === 'paint2';
      m.receiveShadow = k === 'paint';
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.body.add(m);
    }
    const w = factory.wheel(model);
    const rimMat = factory.rimMat(opts.rimColor ?? (model === 'modified' && opts.underglow ? opts.underglow : s.rimColor));
    t.wheelPositions.forEach((p, i) => {
      const hub = new THREE.Group();
      hub.position.copy(p);
      const own = t.wheelParts?.[i];
      if (p.x < 0 && !own) hub.scale.x = -1; // prosedürel: sol tarafta jant yüzü dışarı baksın
      const spin = new THREE.Group();
      const tire = new THREE.Mesh(own?.tire ?? w.tire, factory.materials.tire);
      tire.castShadow = true;
      spin.add(tire, new THREE.Mesh(own?.rim ?? w.rim, rimMat));
      hub.add(spin);
      this.root.add(hub); // tekerlekler gövde sallanmasından bağımsız
      this.wheels.push({ hub, spin, front: i < 2 });
    });

    // sahte temas gölgesi (her kalite seviyesinde)
    if (!blobMat) blobMat = new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.9 });
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.scale.set(s.width * 1.35, 1, s.length * 1.2);
    blob.position.y = 0.015;
    blob.renderOrder = 1;
    this.root.add(blob);

    // far / stop parlamaları
    for (const p of t.headlightPositions) {
      const g = new THREE.Sprite(glowMat(0xfff4dd));
      g.position.copy(p).add(new THREE.Vector3(0, 0, -0.05));
      g.scale.setScalar(0.45);
      g.visible = false; // yalnızca selektörde çizilir (çizim çağrısı tasarrufu)
      this.body.add(g);
      this.headGlows.push(g);
    }
    const ug = opts.underglow ?? s.underglow;
    if (ug) {
      this.underglowMat = new THREE.MeshBasicMaterial({ map: blobShadowTexture(), color: ug, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 1 });
      // blob dokusu siyah; renkli parlama için glow dokusunu kullan
      this.underglowMat.map = glowTexture();
      this.underglow = new THREE.Mesh(underglowGeo, this.underglowMat);
      this.underglow.scale.set(s.width * 2.2, 1, s.length * 1.5);
      this.underglow.position.y = 0.03;
      this.underglow.renderOrder = 2;
      this.root.add(this.underglow);
    }
    this.setLabel(displayName, variant === 'follow' ? 'follower' : variant === 'bride' ? 'bride' : variant === 'gift' ? 'gift' : 'normal');
  }

  setLabel(text: string, style: LabelStyle) {
    if (this.label && this.labelStyle === style && this.displayName === text) return;
    this.displayName = text;
    this.labelStyle = style;
    this.labelTex?.dispose();
    this.labelTex = labelTexture(text, style);
    if (!this.labelMat) {
      this.labelMat = new THREE.SpriteMaterial({ map: this.labelTex, transparent: true, depthTest: false, depthWrite: false });
      this.label = new THREE.Sprite(this.labelMat);
      this.label.scale.set(4.4, 1.1, 1);
      this.label.position.y = this.labelHeight;
      this.label.renderOrder = 10;
      this.root.add(this.label);
    } else {
      this.labelMat.map = this.labelTex;
      this.labelMat.needsUpdate = true;
    }
  }

  setLabelVisible(v: boolean) { if (this.label) this.label.visible = v; }

  addAnim(a: CarAnim) { this.anims.push(a); }
  get busy() { return this.anims.length > 0; }

  /** her kare: animasyonları ilerlet, dönüşümleri uygula */
  update(dt: number, groundSpeed: number, time: number) {
    this.ox = this.oz = this.oyaw = this.oroll = this.opitch = this.olift = 0;
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      a.update(this, Math.min(1, a.t / a.dur), dt);
      if (a.t >= a.dur) { this.anims.splice(i, 1); a.end?.(this); }
    }
    const fwd = Math.max(groundSpeed - this.vz, 0);
    const desiredYaw = Math.atan2(-this.vx, Math.max(fwd, 3));
    this.yaw += (desiredYaw - this.yaw) * Math.min(1, dt * 6);

    this.root.position.set(this.x + this.ox, 0, this.z + this.oz);
    this.root.rotation.y = this.yaw + this.oyaw;
    // süspansiyon: hafif yol titreşimi + ivmelenme ile yunuslama
    const bump = Math.sin(time * 9 + this.id * 1.7) * 0.006 * Math.min(1, fwd / 10);
    this.body.position.y = bump + this.olift;
    this.body.rotation.x = this.opitch + THREE.MathUtils.clamp(-this.vz * 0.004, -0.04, 0.04);
    this.body.rotation.z = this.oroll + THREE.MathUtils.clamp(this.vx * 0.01, -0.06, 0.06);
    // tekerlekler
    const spinRate = fwd / this.wheelR;
    this.wheelAngle -= spinRate * dt;
    const steer = THREE.MathUtils.clamp((desiredYaw - this.yaw) * 3 + this.vx * 0.05, -0.45, 0.45);
    for (const w of this.wheels) {
      w.spin.rotation.x = this.wheelAngle;
      w.hub.rotation.y = w.front ? steer : 0;
    }
    // far selektörü
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
    const on = this.flash > 0 ? (Math.floor(this.flash * 8) % 2 === 0 ? 2.4 : 0.5) : 1;
    for (const g of this.headGlows) { g.visible = this.flash > 0; g.scale.setScalar(0.6 * on); }
    if (this.underglow && this.underglowMat) this.underglowMat.opacity = 0.75 + Math.sin(time * 4 + this.id) * 0.25;
  }

  setShadows(on: boolean) {
    this.body.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = on; });
  }

  dispose() {
    this.labelTex?.dispose();
    this.labelMat?.dispose();
    this.underglowMat?.dispose();
    this.root.removeFromParent();
    this.anims.length = 0;
  }
}
