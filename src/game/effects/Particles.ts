// Havuzlanmış tek çizim çağrılı parçacık sistemi (duman, kıvılcım, havai fişek, konfeti, gül yaprağı).
// Bellek tahsisi yalnızca başlangıçta yapılır; kare başına çöp üretilmez.
import * as THREE from 'three';
import { glowTexture } from './textures';

const vert = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
varying vec4 vColor;
uniform float uScale;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */ `
uniform sampler2D uMap;
varying vec4 vColor;
void main() {
  vec4 t = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
}`;

export interface EmitOpts {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  spread?: number; // rastgele hız
  life?: number;
  size?: number;
  sizeEnd?: number;
  color?: THREE.ColorRepresentation;
  colorJitter?: number;
  alpha?: number;
  gravity?: number;
  drag?: number;
  scroll?: boolean; // dünya ile birlikte geriye kaysın (yere bağlı efektler)
}

export class ParticleSystem {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private a0: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private scroll: Uint8Array;
  private cursor = 0;
  private alive = 0;
  limit: number;
  private tmp = new THREE.Color();
  readonly material: THREE.ShaderMaterial;

  constructor(readonly capacity: number, additive: boolean) {
    this.limit = capacity;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 4);
    this.size = new Float32Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.s0 = new Float32Array(capacity);
    this.s1 = new Float32Array(capacity);
    this.a0 = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.scroll = new Uint8Array(capacity);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag,
      uniforms: { uMap: { value: glowTexture() }, uScale: { value: 500 } },
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }

  setScale(viewportHeight: number, fovDeg: number) {
    this.material.uniforms.uScale.value = viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }

  emit(o: EmitOpts) {
    if (this.alive >= this.limit) return;
    // boş yuva bul (halka arabellek)
    let i = this.cursor;
    for (let n = 0; n < this.capacity; n++) {
      if (this.life[i] <= 0) break;
      i = (i + 1) % this.capacity;
    }
    if (this.life[i] > 0) return;
    this.cursor = (i + 1) % this.capacity;
    const sp = o.spread ?? 0;
    const r = () => (Math.random() * 2 - 1) * sp;
    this.pos[i * 3] = o.x; this.pos[i * 3 + 1] = o.y; this.pos[i * 3 + 2] = o.z;
    this.vel[i * 3] = (o.vx ?? 0) + r(); this.vel[i * 3 + 1] = (o.vy ?? 0) + r(); this.vel[i * 3 + 2] = (o.vz ?? 0) + r();
    const life = (o.life ?? 1) * (0.8 + Math.random() * 0.4);
    this.life[i] = life; this.maxLife[i] = life;
    this.s0[i] = o.size ?? 0.5; this.s1[i] = o.sizeEnd ?? this.s0[i];
    this.tmp.set(o.color ?? 0xffffff);
    const j = o.colorJitter ?? 0;
    if (j) this.tmp.offsetHSL((Math.random() - 0.5) * j, 0, 0);
    this.col[i * 4] = this.tmp.r; this.col[i * 4 + 1] = this.tmp.g; this.col[i * 4 + 2] = this.tmp.b;
    this.a0[i] = o.alpha ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.scroll[i] = o.scroll ? 1 : 0;
    this.alive++;
  }

  update(dt: number, worldSpeed: number) {
    const n = this.capacity;
    let alive = 0;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; continue; }
      alive++;
      const k = 1 - this.life[i] / this.maxLife[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += (this.vel[i * 3 + 2] + (this.scroll[i] ? worldSpeed : 0)) * dt;
      if (this.pos[i * 3 + 1] < 0.02) { this.pos[i * 3 + 1] = 0.02; this.vel[i * 3 + 1] *= -0.3; }
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.col[i * 4 + 3] = this.a0[i] * (k < 0.1 ? k * 10 : 1 - (k - 0.1) / 0.9);
    }
    this.alive = alive;
    const g = this.points.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  clear() { this.life.fill(0); this.size.fill(0); this.alive = 0; }

  dispose() { this.points.geometry.dispose(); this.material.dispose(); }
}
