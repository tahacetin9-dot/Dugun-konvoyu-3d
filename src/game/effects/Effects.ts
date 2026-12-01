// Havai fişek, ışık şovu, lastik izi, uçan emoji ve kamera sarsıntısı. Hepsi havuzlanmış nesnelerle çalışır.
import * as THREE from 'three';
import { ParticleSystem, type EmitOpts } from './Particles';
import { emojiTexture } from './textures';

interface Shell { x: number; y: number; z: number; vx: number; vy: number; vz: number; fuse: number; hue: number; big: boolean }
interface Floater { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; vx: number; vy: number; vz: number; life: number; max: number; spin: number; s: number; follow?: THREE.Object3D; ox: number; oz: number }

const SKID_MAX = 400;

export class Effects {
  readonly group = new THREE.Group();
  readonly smoke = new ParticleSystem(900, false);
  readonly glow = new ParticleSystem(2400, true);
  private shells: Shell[] = [];
  private floaters: Floater[] = [];
  private skid: THREE.InstancedMesh;
  private skidPos = new Float32Array(SKID_MAX * 4); // x, z, yaw, age
  private skidCount = 0;
  private skidCursor = 0;
  private beams: THREE.Mesh[] = [];
  private beamMat: THREE.MeshBasicMaterial[] = [];
  private showTime = 0;
  private showDur = 0;
  private fireworksTime = 0;
  private fireworksRate = 0;
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  shake = 0;
  enabled = { particles: true, fireworks: true };
  centerZ = 0;
  onFirework: (() => void) | null = null;

  constructor(private showLights: THREE.PointLight[]) {
    this.group.add(this.smoke.points, this.glow.points);
    const skidGeo = new THREE.PlaneGeometry(0.24, 0.7).rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.skid = new THREE.InstancedMesh(skidGeo, skidMat, SKID_MAX);
    this.skid.count = 0;
    this.skid.frustumCulled = false;
    this.skid.renderOrder = 1;
    this.group.add(this.skid);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.MeshBasicMaterial({ color: 0xff00ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const g = new THREE.ConeGeometry(2.2, 26, 16, 1, true).translate(0, -13, 0);
      const b = new THREE.Mesh(g, m);
      b.visible = false;
      b.renderOrder = 7;
      this.beams.push(b);
      this.beamMat.push(m);
      this.group.add(b);
    }
  }

  setLimits(factor: number) {
    this.smoke.limit = Math.floor(this.smoke.capacity * factor);
    this.glow.limit = Math.floor(this.glow.capacity * factor);
  }

  emitSmoke(o: EmitOpts) { if (this.enabled.particles) this.smoke.emit(o); }
  emitGlow(o: EmitOpts) { if (this.enabled.particles) this.glow.emit(o); }

  sparks(x: number, y: number, z: number, n = 60) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 4 + Math.random() * 9;
      this.emitGlow({ x, y, z, vx: Math.cos(a) * s, vy: 2 + Math.random() * 6, vz: Math.sin(a) * s, life: 0.7, size: 0.35, sizeEnd: 0.05, color: i % 3 ? 0xffb347 : 0xfff1c1, gravity: 14, drag: 1.5, scroll: true });
    }
  }

  debris(x: number, y: number, z: number, n = 30) {
    for (let i = 0; i < n; i++) {
      this.emitSmoke({ x, y, z, vy: 1.5, spread: 2.5, life: 2.2, size: 1.2, sizeEnd: 4.5, color: 0x55524f, alpha: 0.55, drag: 1.2, scroll: true });
    }
  }

  confetti(x: number, y: number, z: number, n = 80) {
    const cols = [0xff4f8b, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xffffff, 0xf72585];
    for (let i = 0; i < n; i++) {
      this.emitGlow({ x, y, z, vx: (Math.random() - 0.5) * 8, vy: 6 + Math.random() * 7, vz: (Math.random() - 0.5) * 8, life: 2.6, size: 0.3, color: cols[i % cols.length], gravity: 5, drag: 1.4, alpha: 0.9 });
    }
  }

  /** Aracın etrafında dönen renkli halka (donut dansı) */
  ring(x: number, z: number, t: number) {
    for (let i = 0; i < 6; i++) {
      const a = t * 7 + (i / 6) * Math.PI * 2;
      this.tmpColor.setHSL((t * 0.6 + i / 6) % 1, 1, 0.6);
      this.emitGlow({ x: x + Math.cos(a) * 3.2, y: 0.4 + (i % 3) * 0.6, z: z + Math.sin(a) * 3.2, vy: 1.5, life: 0.9, size: 0.6, sizeEnd: 0.1, color: this.tmpColor.getHex() });
    }
  }

  petals(x: number, y: number, z: number, n = 50) {
    for (let i = 0; i < n; i++) {
      this.emitGlow({ x, y, z, vx: (Math.random() - 0.5) * 6, vy: 3 + Math.random() * 5, vz: (Math.random() - 0.5) * 6, life: 2.2, size: 0.45, sizeEnd: 0.25, color: i % 4 ? 0xe0103a : 0xff6f91, gravity: 3, drag: 1.2 });
    }
  }

  addSkid(x: number, z: number, yaw: number) {
    const i = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % SKID_MAX;
    this.skidPos[i * 4] = x; this.skidPos[i * 4 + 1] = z; this.skidPos[i * 4 + 2] = yaw; this.skidPos[i * 4 + 3] = 0;
    this.skidCount = Math.min(SKID_MAX, this.skidCount + 1);
  }

  /** Uçan emoji (🌹 🍩 🚀 ❤️ 👑) */
  floatEmoji(emoji: string, x: number, y: number, z: number, opts: Partial<Pick<Floater, 'vx' | 'vy' | 'vz' | 'spin' | 's' | 'follow'>> & { life?: number } = {}) {
    if (this.floaters.length > 60) return;
    const mat = new THREE.SpriteMaterial({ map: emojiTexture(emoji), transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 9;
    sprite.position.set(x, y, z);
    const s = opts.s ?? 1.4;
    sprite.scale.setScalar(s);
    this.group.add(sprite);
    this.floaters.push({
      sprite, mat, vx: opts.vx ?? (Math.random() - 0.5) * 1.5, vy: opts.vy ?? 2, vz: opts.vz ?? 0,
      life: opts.life ?? 2.5, max: opts.life ?? 2.5, spin: opts.spin ?? 0, s, follow: opts.follow, ox: x, oz: z,
    });
  }

  fireworks(seconds: number, rate: number) {
    if (!this.enabled.fireworks) return;
    this.fireworksTime = Math.max(this.fireworksTime, seconds);
    this.fireworksRate = Math.max(this.fireworksRate, rate);
  }

  launchShell(big = false) {
    this.shells.push({
      x: (Math.random() - 0.5) * 30, y: 0, z: this.centerZ - 25 - Math.random() * 50,
      vx: (Math.random() - 0.5) * 3, vy: 24 + Math.random() * 9, vz: 0,
      fuse: 1.1 + Math.random() * 0.5, hue: Math.random(), big,
    });
    this.onFirework?.();
  }

  lightShow(seconds: number) {
    this.showDur = Math.max(this.showDur - this.showTime, seconds);
    this.showTime = 0;
    for (const b of this.beams) b.visible = true;
  }

  update(dt: number, worldSpeed: number, time: number) {
    this.smoke.update(dt, worldSpeed);
    this.glow.update(dt, worldSpeed);

    // havai fişekler
    if (this.fireworksTime > 0) {
      this.fireworksTime -= dt;
      if (Math.random() < this.fireworksRate * dt) this.launchShell(Math.random() < 0.3);
      if (this.fireworksTime <= 0) this.fireworksRate = 0;
    }
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.fuse -= dt;
      s.vy -= 9 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      this.emitGlow({ x: s.x, y: s.y, z: s.z, life: 0.4, size: 0.4, sizeEnd: 0.05, color: 0xffe0a0, alpha: 0.8 });
      if (s.fuse <= 0) {
        const n = s.big ? 160 : 100;
        const sp = s.big ? 16 : 11;
        this.tmpColor.setHSL(s.hue, 1, 0.6);
        const c1 = this.tmpColor.getHex();
        this.tmpColor.setHSL((s.hue + 0.15) % 1, 1, 0.7);
        const c2 = this.tmpColor.getHex();
        for (let k = 0; k < n; k++) {
          const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
          const v = sp * (0.85 + Math.random() * 0.15);
          this.glow.emit({ x: s.x, y: s.y, z: s.z, vx: r * Math.cos(a) * v, vy: u * v, vz: r * Math.sin(a) * v, life: 1.8, size: s.big ? 1.1 : 0.8, sizeEnd: 0.1, color: k % 2 ? c1 : c2, gravity: 4, drag: 1.3 });
        }
        this.glow.emit({ x: s.x, y: s.y, z: s.z, life: 0.35, size: 18, sizeEnd: 4, color: c1, alpha: 0.6 });
        this.shells.splice(i, 1);
      }
    }

    // uçan emojiler
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      if (f.follow) {
        f.ox += f.vx * dt; f.oz += f.vz * dt;
        f.sprite.position.set(f.follow.position.x + f.ox, f.sprite.position.y + f.vy * dt, f.follow.position.z + f.oz);
      } else {
        f.sprite.position.x += f.vx * dt; f.sprite.position.y += f.vy * dt; f.sprite.position.z += (f.vz + worldSpeed * 0) * dt;
      }
      f.mat.rotation += f.spin * dt;
      const k = f.life / f.max;
      f.mat.opacity = Math.min(1, k * 3);
      f.sprite.scale.setScalar(f.s * (0.6 + 0.4 * Math.min(1, (1 - k) * 6)));
      if (f.life <= 0) { f.sprite.removeFromParent(); f.mat.dispose(); this.floaters.splice(i, 1); }
    }

    // lastik izleri: yol ile birlikte kayar ve solar
    if (this.skidCount) {
      const d = this.dummy;
      let visible = 0;
      for (let i = 0; i < this.skidCount; i++) {
        this.skidPos[i * 4 + 1] += worldSpeed * dt;
        this.skidPos[i * 4 + 3] += dt;
        const gone = this.skidPos[i * 4 + 3] > 14 || this.skidPos[i * 4 + 1] > 80;
        d.position.set(this.skidPos[i * 4], 0.02, this.skidPos[i * 4 + 1]);
        d.rotation.set(0, this.skidPos[i * 4 + 2], 0);
        d.scale.setScalar(gone ? 0 : 1);
        d.updateMatrix();
        this.skid.setMatrixAt(i, d.matrix);
        if (!gone) visible++;
      }
      this.skid.count = this.skidCount;
      this.skid.instanceMatrix.needsUpdate = true;
      if (!visible) { this.skidCount = 0; this.skidCursor = 0; this.skid.count = 0; }
    }

    // ışık şovu
    if (this.showDur > 0) {
      this.showTime += dt;
      const k = this.showTime / this.showDur;
      const fade = Math.min(1, this.showTime * 2, (this.showDur - this.showTime) * 1.5);
      this.beams.forEach((b, i) => {
        const side = i % 2 ? 1 : -1;
        b.position.set(side * 8, 14, this.centerZ - 10 - Math.floor(i / 2) * 18);
        b.rotation.set(Math.sin(time * 1.3 + i) * 0.6, 0, side * (0.35 + Math.sin(time * 1.7 + i * 2) * 0.35));
        this.beamMat[i].color.setHSL((time * 0.25 + i / 6) % 1, 1, 0.55);
        this.beamMat[i].opacity = 0.16 * fade;
      });
      this.showLights.forEach((l, i) => {
        l.color.setHSL((time * 0.3 + i * 0.5) % 1, 1, 0.5);
        l.intensity = 90 * fade;
        l.position.set((i ? 6 : -6) + Math.sin(time * 2 + i) * 3, 6, this.centerZ - 6 - i * 12);
      });
      if (k >= 1) {
        this.showDur = 0;
        this.beams.forEach((b) => { b.visible = false; });
        this.showLights.forEach((l) => { l.intensity = 0; });
      }
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
  }

  clear() {
    this.smoke.clear(); this.glow.clear();
    this.shells.length = 0;
    this.floaters.forEach((f) => { f.sprite.removeFromParent(); f.mat.dispose(); });
    this.floaters.length = 0;
    this.skidCount = 0; this.skid.count = 0;
    this.fireworksTime = 0; this.showDur = 0;
    this.beams.forEach((b) => { b.visible = false; });
    this.showLights.forEach((l) => { l.intensity = 0; });
  }

  dispose() {
    this.clear();
    this.smoke.dispose(); this.glow.dispose();
    this.skid.geometry.dispose(); (this.skid.material as THREE.Material).dispose(); this.skid.dispose();
    this.beams.forEach((b) => b.geometry.dispose());
    this.beamMat.forEach((m) => m.dispose());
    this.group.removeFromParent();
  }
}
