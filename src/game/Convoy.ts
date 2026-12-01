// Konvoy sıralaması ve araç hareketi. cars[0] = lider (en önde, orta şeritte, taçlı).
// Diğer araçlar zikzak düzende iki şeritte dizilir. Uzun mesafeli yer değiştirmelerde (gül ile öne geçme)
// araç dış şeride çıkıp sollar, sonra yerine döner.
import * as THREE from 'three';
import { Car } from './cars/Car';
import { emojiTexture, glowTexture } from './effects/textures';

export const SPACING = 7.4;
const LANE = 1.75;
const OVERTAKE_X = 4.6;

export class Convoy {
  readonly group = new THREE.Group();
  cars: Car[] = [];
  leaving: Car[] = [];
  private crown: THREE.Sprite;
  private leaderRing: THREE.Mesh;
  private lastLeader: Car | null = null;
  onLeaderChange: ((c: Car | null) => void) | null = null;

  constructor() {
    this.crown = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture('👑'), depthTest: false, transparent: true }));
    this.crown.scale.setScalar(1.3);
    this.crown.renderOrder = 11;
    this.group.add(this.crown);
    const ringMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffc83d, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.leaderRing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ringMat);
    this.leaderRing.scale.set(4.2, 1, 7.5);
    this.leaderRing.position.y = 0.04;
    this.leaderRing.renderOrder = 2;
    this.group.add(this.leaderRing);
  }

  get leader() { return this.cars[0] ?? null; }
  get tailZ() { return Math.max(0, (this.cars.length - 1) * SPACING); }

  find(user: string) { return this.cars.find((c) => c.user === user) ?? null; }
  has(user: string) { return this.cars.some((c) => c.user === user); }

  slot(i: number): [number, number] {
    if (i === 0) return [0, 0];
    return [i % 2 ? -LANE : LANE, i * SPACING];
  }

  insert(car: Car, index: number, spawnBehind = true) {
    index = Math.max(0, Math.min(this.cars.length, index));
    this.cars.splice(index, 0, car);
    if (spawnBehind) {
      // arkadan, dış şeritten gelsin
      car.x = (Math.random() < 0.5 ? -1 : 1) * OVERTAKE_X;
      car.z = this.tailZ + 40;
      car.vz = -12;
    }
    this.group.add(car.root);
  }

  moveTo(car: Car, index: number) {
    const i = this.cars.indexOf(car);
    if (i < 0) return;
    this.cars.splice(i, 1);
    this.cars.splice(Math.max(0, Math.min(this.cars.length, index)), 0, car);
  }

  /** Aynı konumda aracı yenisiyle değiştir (kalite değişince model yenileme) */
  replace(oldCar: Car, newCar: Car) {
    const i = this.cars.indexOf(oldCar);
    if (i < 0) return;
    newCar.x = oldCar.x; newCar.z = oldCar.z; newCar.vx = oldCar.vx; newCar.vz = oldCar.vz; newCar.yaw = oldCar.yaw;
    this.cars[i] = newCar;
    this.group.add(newCar.root);
    oldCar.dispose();
  }

  /** Konvoydan çıkar: araç yavaşlayıp geride kalır, görüş dışına çıkınca bellekten silinir */
  remove(car: Car) {
    const i = this.cars.indexOf(car);
    if (i >= 0) this.cars.splice(i, 1);
    car.leaving = true;
    this.leaving.push(car);
  }

  clear() {
    for (const c of [...this.cars, ...this.leaving]) c.dispose();
    this.cars = []; this.leaving = [];
  }

  /** Etiketleri ekranda okunur boyutta tut: uzaktakiler küçülmesin, yakındakiler ekranı kaplamasın */
  private scaleLabel(c: Car, cam: THREE.Vector3) {
    if (!c.label) return;
    const d = cam.distanceTo(c.root.position);
    const s = THREE.MathUtils.clamp(d * 0.05, 0.4, 2.3);
    c.label.scale.set(s * 4, s, 1);
    c.label.position.y = c.labelHeight + (s - 0.4) * 0.35;
    (c.label.material as THREE.SpriteMaterial).opacity = 1 - THREE.MathUtils.smoothstep(d, 75, 115);
  }

  update(dt: number, groundSpeed: number, time: number, cam: THREE.Vector3) {
    const n = this.cars.length;
    for (let i = 0; i < n; i++) {
      const c = this.cars[i];
      const [sx, sz] = this.slot(i);
      c.targetX = sx; c.targetZ = sz;
      const dz = sz - c.z;
      let tx = sx;
      if (Math.abs(dz) > 9) tx = (c.x >= 0 ? 1 : -1) * OVERTAKE_X; // sollama şeridi
      this.spring(c, tx, sz, dt, Math.abs(dz) > 9 ? 16 : 10);
      c.update(dt, groundSpeed, time);
      this.scaleLabel(c, cam);
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const c = this.leaving[i];
      this.spring(c, (c.x >= 0 ? 1 : -1) * OVERTAKE_X, c.z + 40, dt, 8);
      c.update(dt, groundSpeed, time);
      if (c.z > this.tailZ + 70) { c.dispose(); this.leaving.splice(i, 1); }
    }
    const L = this.leader;
    if (L !== this.lastLeader) { this.lastLeader = L; this.onLeaderChange?.(L); }
    this.crown.visible = this.leaderRing.visible = !!L;
    if (L) {
      const ly = L.label ? L.label.position.y + L.label.scale.y * 0.75 : L.labelHeight + 1;
      this.crown.scale.setScalar(L.label ? L.label.scale.y * 1.1 : 1.3);
      this.crown.position.set(L.root.position.x, ly + Math.sin(time * 3) * 0.08, L.root.position.z);
      this.leaderRing.position.x = L.root.position.x;
      this.leaderRing.position.z = L.root.position.z;
      (this.leaderRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(time * 4) * 0.25;
    }
  }

  private spring(c: Car, tx: number, tz: number, dt: number, maxV: number) {
    const k = 1.6, d = 2 * Math.sqrt(k) * 1.05;
    c.vx += ((tx - c.x) * k * 1.6 - c.vx * d * 1.2) * dt;
    c.vz += ((tz - c.z) * k - c.vz * d) * dt;
    c.vx = THREE.MathUtils.clamp(c.vx, -5, 5);
    c.vz = THREE.MathUtils.clamp(c.vz, -maxV, maxV);
    c.x += c.vx * dt;
    c.z += c.vz * dt;
  }

  dispose() {
    this.clear();
    this.crown.material.dispose();
    this.leaderRing.geometry.dispose();
    (this.leaderRing.material as THREE.Material).dispose();
    this.group.removeFromParent();
  }
}
