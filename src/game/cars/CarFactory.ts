// Prosedürel, PBR malzemeli araç geometrisi üretir. Her tarz için geometri bir kez üretilir ve
// tüm araçlar arasında paylaşılır (tekrar kullanım + düşük bellek). Boya malzemeleri renk bazında önbelleklenir.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_STYLES, type CarModelId, type CarStyle } from './carModels';
import { loadRealCar } from './RealCar';

export type PartKey = 'paint' | 'glass' | 'trim' | 'chrome' | 'headlight' | 'taillight' | 'accent' | 'deco' | 'decoPink' | 'caliper';

export interface CarTemplate {
  style: CarStyle;
  /** parça anahtarı -> birleştirilmiş geometri (gerçek modelde ek anahtarlar olabilir: paint2, signal, rim, tire, disc, mech:*) */
  parts: Partial<Record<string, THREE.BufferGeometry>>;
  /** gerçek modelde her tekerleğin kendi geometrisi (merkezli, aks X) */
  wheelParts?: { tire: THREE.BufferGeometry; rim: THREE.BufferGeometry }[];
  wheelPositions: THREE.Vector3[]; // dünya koordinatında (araç yerel), sıra: ön sol, ön sağ, arka sol, arka sağ
  headlightPositions: THREE.Vector3[];
  taillightPositions: THREE.Vector3[];
  exhaustPositions: THREE.Vector3[];
  labelHeight: number;
}

export interface WheelParts { tire: THREE.BufferGeometry; rim: THREE.BufferGeometry }

type GeoBucket = Map<PartKey, THREE.BufferGeometry[]>;

function push(b: GeoBucket, k: PartKey, g: THREE.BufferGeometry) {
  // mergeGeometries tutarlı öznitelik ister: hepsini indeksli + uv'li yap
  const geo = g.index ? g : g;
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  if (!b.has(k)) b.set(k, []);
  b.get(k)!.push(geo.index ? geo.toNonIndexed() : geo);
}

/** Şekil uzayında (x = boy, ileri +x; y = yükseklik; z = genişlik merkezli) kutu */
function box(w: number, h: number, d: number, x: number, y: number, z: number, rotZ = 0, rotX = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}
function cyl(rTop: number, rBot: number, len: number, seg: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z') {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg, 1);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function extrude(shape: THREE.Shape, depth: number, bevel: number, curveSegments = 10) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 3,
    curveSegments,
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}

/**
 * Ekstrüzyon kutu gibi dik yan yüzeyler üretir. Gerçek araç hissi için genişliği yüksekliğe
 * (omuz/tavan içe eğimi) ve boy konumuna (burun/kuyruk yuvarlaması) göre daraltır, sonra yumuşak normaller hesaplar.
 */
function sculpt(g: THREE.BufferGeometry, fn: (x: number, y: number) => number) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) * fn(pos.getX(i), pos.getY(i)));
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  g.dispose();
  return m;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function bodyShape(s: CarStyle) {
  const L = s.length, R = s.wheelR, aR = R + 0.06, c = s.clearance;
  const xr = s.rearOH, xf = L - s.frontOH;
  const sh = new THREE.Shape();
  sh.moveTo(0.04, c + 0.12);
  sh.quadraticCurveTo(0.04, c, 0.2, c);
  sh.lineTo(xr - aR, c);
  sh.lineTo(xr - aR, R);
  sh.absarc(xr, R, aR, Math.PI, 0, true);
  sh.lineTo(xr + aR, c);
  sh.lineTo(xf - aR, c);
  sh.lineTo(xf - aR, R);
  sh.absarc(xf, R, aR, Math.PI, 0, true);
  sh.lineTo(xf + aR, c);
  sh.lineTo(L - 0.16, c);
  sh.quadraticCurveTo(L, c, L, c + 0.2);
  sh.lineTo(L - 0.01, s.noseH - 0.08);
  sh.quadraticCurveTo(L - 0.03, s.noseH, L - 0.2, s.noseH + 0.01);
  const hoodMid = (L - 0.2 + s.wsBase) / 2;
  sh.quadraticCurveTo(hoodMid, (s.noseH + s.beltH) / 2 + s.hoodBulge, s.wsBase, s.beltH);
  sh.lineTo(s.rearGlassBase, s.beltH);
  // bagaj / arka
  sh.quadraticCurveTo(s.trunkEnd + 0.05, s.tailH + 0.01, s.trunkEnd, s.tailH);
  // eğimli arka panel + tampon çıkıntısı
  sh.quadraticCurveTo(0.05, s.tailH - 0.03, 0.04, s.tailH - 0.3);
  sh.quadraticCurveTo(-0.01, s.tailH - 0.34, 0.0, s.tailH - 0.42);
  sh.lineTo(0.0, c + 0.2);
  sh.quadraticCurveTo(0.0, c + 0.12, 0.04, c + 0.12);
  return sh;
}

function cabinShape(s: CarStyle) {
  const sh = new THREE.Shape();
  const y0 = s.beltH - 0.03;
  sh.moveTo(s.rearGlassBase + 0.02, y0);
  sh.lineTo(s.wsBase, y0);
  // ön cam
  sh.quadraticCurveTo(s.roofFront + (s.wsBase - s.roofFront) * 0.35, s.roofH - 0.02, s.roofFront - 0.05, s.roofH);
  sh.quadraticCurveTo((s.roofFront + s.roofRear) / 2, s.roofH + 0.04, s.roofRear + 0.05, s.roofH);
  // arka cam
  sh.quadraticCurveTo(s.roofRear - (s.roofRear - s.rearGlassBase) * 0.25, s.roofH - 0.03, s.rearGlassBase + 0.02, y0);
  return sh;
}

function roofShape(s: CarStyle) {
  const sh = new THREE.Shape();
  const f = s.roofFront - 0.1, r = s.roofRear + 0.12, top = s.roofH + 0.035;
  sh.moveTo(r, s.roofH - 0.04);
  sh.lineTo(f, s.roofH - 0.04);
  sh.quadraticCurveTo(f + 0.05, top, f - 0.05, top);
  sh.quadraticCurveTo((f + r) / 2, top + 0.025, r + 0.03, top);
  sh.quadraticCurveTo(r - 0.04, top, r, s.roofH - 0.04);
  return sh;
}

function buildBody(s: CarStyle): CarTemplate {
  const b: GeoBucket = new Map();
  const L = s.length, W = s.width, hw = W / 2;
  const c = s.clearance;

  const plan = (x: number) => 1 - 0.11 * smooth(L - 0.6, L, x) ** 1.6 - 0.09 * (1 - smooth(0, 0.5, x)) ** 1.6;
  const bodyTaper = (x: number, y: number) =>
    plan(x) * (1 - 0.06 * smooth(s.beltH - 0.3, s.beltH + 0.02, y) - 0.03 * (1 - smooth(c, c + 0.25, y)));
  const cabinBase = (W - 0.18) * 0.94;
  const cabinTaper = (x: number, y: number) => {
    const k = smooth(s.beltH, s.roofH, y);
    return plan(x) * (1 - 0.2 * k);
  };
  push(b, 'paint', sculpt(extrude(bodyShape(s), W, 0.07, 16), bodyTaper));
  push(b, 'glass', sculpt(extrude(cabinShape(s), cabinBase, 0.06, 12), cabinTaper));
  push(b, 'paint', sculpt(extrude(roofShape(s), cabinBase * 0.8 - 0.06, 0.03, 10), () => 1));

  // B sütunu ve cam çıtaları
  const bx = (s.wsBase + s.rearGlassBase) / 2 + 0.1;
  for (const side of [-1, 1]) {
    const pil = new THREE.BoxGeometry(0.1, s.roofH - s.beltH - 0.02, 0.03);
    pil.rotateX(side * -0.2);
    pil.translate(bx, (s.roofH + s.beltH) / 2 - 0.01, side * (cabinBase / 2) * 0.9);
    push(b, 'trim', pil);
    push(b, 'chrome', box(s.wsBase - s.rearGlassBase - 0.1, 0.025, 0.03, (s.wsBase + s.rearGlassBase) / 2, s.beltH - 0.015, side * (hw * 0.94 - 0.02)));
    // marşpiyel
    push(b, 'trim', box(L - s.frontOH - s.rearOH - 0.9, 0.08, 0.06, (s.rearOH + L - s.frontOH) / 2, c + 0.05, side * (hw - 0.02)));
    // ayna
    push(b, 'paint', box(0.16, 0.1, 0.2, s.wsBase - 0.12, s.beltH + 0.1, side * (hw + 0.08)));
    push(b, 'trim', box(0.06, 0.04, 0.12, s.wsBase - 0.05, s.beltH + 0.03, side * (hw + 0.01)));
    // kapı kolları
    push(b, 'chrome', box(0.14, 0.025, 0.02, s.wsBase - 0.6, s.beltH - 0.12, side * (hw + 0.005)));
    push(b, 'chrome', box(0.14, 0.025, 0.02, bx - 0.35, s.beltH - 0.12, side * (hw + 0.005)));
  }

  // ---- ön yüz ----
  const frontX = L - 0.02;
  const lightY = s.noseH - 0.13;
  const headlightPositions: THREE.Vector3[] = [];
  for (const side of [-1, 1]) {
    const z = side * (hw - 0.3);
    push(b, 'trim', box(0.12, 0.13, 0.46, frontX - 0.03, lightY, z));
    headlightPositions.push(new THREE.Vector3(frontX + 0.03, lightY, z));
    if (s.lights === 'angel') {
      for (const dz of [-0.1, 0.1]) {
        const ring = new THREE.TorusGeometry(0.055, 0.012, 6, 16);
        ring.rotateY(Math.PI / 2);
        ring.translate(frontX + 0.035, lightY, z + dz);
        push(b, 'headlight', ring);
      }
    } else if (s.lights === 'strip') {
      push(b, 'headlight', box(0.03, 0.025, 0.42, frontX + 0.035, lightY + 0.035, z));
      push(b, 'headlight', box(0.03, 0.05, 0.12, frontX + 0.035, lightY - 0.02, z + side * 0.12));
    } else if (s.lights === 'sharp') {
      push(b, 'headlight', box(0.03, 0.022, 0.4, frontX + 0.035, lightY + 0.04, z, 0, side * 0.12));
      push(b, 'headlight', box(0.03, 0.045, 0.14, frontX + 0.035, lightY - 0.015, z - side * 0.08));
    } else {
      push(b, 'headlight', cyl(0.06, 0.06, 0.03, 16, frontX + 0.035, lightY, z, 'x'));
    }
  }
  const gY = s.noseH - 0.22;
  switch (s.grille) {
    case 'kidney':
    case 'kidneyTall': {
      const h = s.grille === 'kidneyTall' ? 0.3 : 0.18;
      for (const side of [-1, 1]) {
        push(b, 'chrome', box(0.05, h + 0.03, 0.25, frontX + 0.0, gY + 0.02, side * 0.15));
        push(b, 'trim', box(0.06, h, 0.22, frontX + 0.01, gY + 0.02, side * 0.15));
      }
      break;
    }
    case 'wide':
      push(b, 'chrome', box(0.05, 0.25, 0.82, frontX, gY + 0.03, 0));
      push(b, 'trim', box(0.06, 0.22, 0.78, frontX + 0.005, gY + 0.03, 0));
      push(b, 'chrome', box(0.07, 0.025, 0.78, frontX + 0.01, gY + 0.03, 0));
      push(b, 'chrome', cyl(0.07, 0.07, 0.02, 20, frontX + 0.03, gY + 0.03, 0, 'x'));
      break;
    case 'hex': {
      const hex = new THREE.CylinderGeometry(0.34, 0.34, 0.06, 6);
      hex.rotateZ(Math.PI / 2);
      hex.scale(1, 0.75, 1.35);
      hex.translate(frontX - 0.01, gY - 0.02, 0);
      push(b, 'trim', hex);
      for (let i = -2; i <= 2; i++) push(b, 'chrome', box(0.07, 0.012, 0.7 - Math.abs(i) * 0.08, frontX + 0.01, gY - 0.02 + i * 0.07, 0));
      break;
    }
    case 'slim':
      push(b, 'trim', box(0.06, 0.09, 1.0, frontX, lightY, 0));
      push(b, 'accent', box(0.065, 0.014, 1.38, frontX + 0.01, lightY - 0.05, 0));
      push(b, 'trim', box(0.06, 0.2, 0.95, frontX - 0.02, c + 0.24, 0));
      break;
    case 'pana':
      push(b, 'trim', box(0.06, 0.3, 0.62, frontX, gY, 0));
      for (let i = -5; i <= 5; i++) push(b, 'chrome', box(0.07, 0.28, 0.012, frontX + 0.01, gY, i * 0.05));
      break;
  }
  // alt hava girişleri
  for (const side of [-1, 1]) push(b, 'trim', box(0.06, 0.14, 0.3, frontX - 0.05, c + 0.22, side * (hw - 0.3)));

  // ---- arka ----
  const tailY = s.tailH - 0.13;
  const taillightPositions: THREE.Vector3[] = [];
  for (const side of [-1, 1]) {
    const z = side * (hw - 0.28);
    // stop grubu: koyu çerçeve + kırmızı LED + iç şerit
    push(b, 'trim', box(0.06, 0.14, 0.5, 0.065, tailY, z * 0.97, -0.3));
    push(b, 'taillight', box(0.05, 0.1, 0.46, 0.06, tailY, z * 0.97, -0.3));
    push(b, 'chrome', box(0.055, 0.012, 0.36, 0.055, tailY - 0.02, z * 0.97, -0.3));
    taillightPositions.push(new THREE.Vector3(0.0, tailY, z * 0.97));
  }
  if (s.lights === 'strip' || s.id === 'amg') push(b, 'taillight', box(0.04, 0.025, W - 1.1, 0.06, tailY + 0.03, 0, -0.3));
  // alt arka tampon / difüzör (boyalı yüzeyi bölerek daha gerçekçi görünüm)
  push(b, 'trim', box(0.12, 0.22, W - 0.22, 0.03, c + 0.13, 0));
  for (let i = -3; i <= 3; i++) push(b, 'trim', box(0.2, 0.12, 0.015, 0.02, c + 0.08, i * 0.12));
  // ön alt tampon
  push(b, 'trim', box(0.1, 0.1, W - 0.4, L - 0.04, c + 0.07, 0));
  const exhaustPositions: THREE.Vector3[] = [];
  const exZ = s.exhaust === 4 ? [-0.62, -0.47, 0.47, 0.62] : [-0.55, 0.55];
  for (const z of exZ) {
    push(b, 'chrome', cyl(0.045, 0.045, 0.18, 12, 0.02, c + 0.12, z * (W / 1.9), 'x'));
    exhaustPositions.push(new THREE.Vector3(-0.08, c + 0.12, z * (W / 1.9)));
  }
  // spoiler
  switch (s.spoiler) {
    case 'lip': push(b, 'paint', box(0.12, 0.03, W - 0.4, s.trunkEnd + 0.08, s.tailH + 0.02, 0, -0.2)); break;
    case 'duck': push(b, 'paint', box(0.18, 0.05, W - 0.3, s.trunkEnd + 0.1, s.tailH + 0.02, 0, -0.35)); break;
    case 'roof': push(b, 'paint', box(0.22, 0.04, W - 0.4, s.roofRear - 0.02, s.roofH + 0.02, 0, -0.15)); break;
    case 'wing':
      for (const side of [-1, 1]) push(b, 'trim', box(0.12, 0.28, 0.04, 0.32, s.tailH + 0.13, side * 0.55));
      push(b, 'trim', box(0.36, 0.035, W - 0.1, 0.28, s.tailH + 0.29, 0, -0.12));
      for (const side of [-1, 1]) push(b, 'trim', box(0.4, 0.14, 0.02, 0.28, s.tailH + 0.29, side * (W / 2 - 0.05)));
      break;
  }
  if (s.id === 'modified') {
    // kaput hava girişi + ön splitter + yan şerit
    push(b, 'trim', box(0.4, 0.04, 0.5, L - 1.05, s.noseH + 0.08, 0, -0.12));
    push(b, 'trim', box(0.25, 0.025, W + 0.06, L - 0.05, c + 0.02, 0));
    for (const side of [-1, 1]) push(b, 'accent', box(L - 1.8, 0.05, 0.02, L / 2, s.beltH - 0.25, side * (hw + 0.004)));
  }
  if (s.id === 'amg' || s.id === 'msedan' || s.id === 'mcoupe') {
    // kaput çizgileri
    for (const side of [-1, 1]) push(b, 'paint', box(0.9, 0.03, 0.05, L - 1.3, s.noseH + 0.1 + s.hoodBulge, side * 0.3, -0.1));
  }

  // ---- gelin arabası süslemeleri ----
  if (s.id === 'bride') {
    const hoodX = L - 0.85, hoodY = s.noseH + 0.12;
    // kaput üzerinde büyük kurdele fiyonk
    for (const side of [-1, 1]) {
      const loop = new THREE.TorusGeometry(0.17, 0.045, 8, 18);
      loop.scale(1.3, 0.8, 0.7);
      loop.rotateY(Math.PI / 2);
      loop.rotateX(side * 0.5);
      loop.translate(hoodX, hoodY + 0.05, side * 0.2);
      push(b, 'decoPink', loop);
    }
    push(b, 'decoPink', new THREE.SphereGeometry(0.07, 10, 8).translate(hoodX, hoodY + 0.05, 0));
    // kurdeleler: fiyonktan aynalara
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(hoodX, hoodY + 0.03, 0),
        new THREE.Vector3(hoodX - 0.4, s.noseH + 0.12, side * 0.5),
        new THREE.Vector3(s.wsBase - 0.12, s.beltH + 0.12, side * (hw + 0.08)),
      ]);
      push(b, 'deco', new THREE.TubeGeometry(curve, 16, 0.018, 5, false));
      const curve2 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(hoodX, hoodY + 0.03, 0),
        new THREE.Vector3(L - 0.3, s.noseH - 0.02, side * 0.45),
        new THREE.Vector3(L - 0.05, s.noseH - 0.18, side * (hw - 0.25)),
      ]);
      push(b, 'deco', new THREE.TubeGeometry(curve2, 12, 0.016, 5, false));
    }
    // çiçek demetleri (kaput ve bagaj)
    const rnd = mulberry(7);
    for (let i = 0; i < 26; i++) {
      const onTrunk = i >= 16;
      const x = onTrunk ? s.trunkEnd + 0.25 + rnd() * 0.3 : hoodX + 0.15 + rnd() * 0.3;
      const y = (onTrunk ? s.tailH : s.noseH + 0.06) + 0.05 + rnd() * 0.06;
      const z = (rnd() - 0.5) * (onTrunk ? 0.9 : 0.6);
      push(b, rnd() > 0.45 ? 'deco' : 'decoPink', new THREE.IcosahedronGeometry(0.045 + rnd() * 0.03, 0).translate(x, y, z));
    }
    // tavan çiçek çizgisi
    for (let i = 0; i < 9; i++) {
      push(b, i % 2 ? 'deco' : 'decoPink', new THREE.IcosahedronGeometry(0.05, 0).translate(s.roofRear + 0.15 + i * ((s.roofFront - s.roofRear - 0.3) / 8), s.roofH + 0.07, 0));
    }
  }

  // fren kaliperleri gövdeye birleştirilir (araç başına 4 yerine 1 çizim çağrısı)
  {
    const xr0 = s.rearOH, xf0 = L - s.frontOH, wz0 = hw - s.wheelInset, rr = s.wheelR * 0.7;
    for (const x of [xr0, xf0]) for (const side of [-1, 1]) {
      push(b, 'caliper', box(0.2, 0.14, 0.06, x - rr * 0.45, s.wheelR + rr * 0.35, side * (wz0 + s.tireWidth / 2 - 0.1), -0.6));
    }
  }

  // ---- son dönüşüm: şekil uzayı -> araç yerel (ileri = -Z, merkezli) ----
  const toLocal = new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(-L / 2, 0, 0));
  const parts: CarTemplate['parts'] = {};
  for (const [k, list] of b) {
    const merged = mergeGeometries(list, false);
    if (!merged) continue;
    merged.applyMatrix4(toLocal);
    merged.computeBoundingSphere();
    parts[k] = merged;
    list.forEach((g) => g.dispose());
  }
  const map = (v: THREE.Vector3) => v.applyMatrix4(toLocal);
  const xr = s.rearOH, xf = L - s.frontOH, wz = hw - s.wheelInset;
  const wheelPositions = [
    new THREE.Vector3(xf, s.wheelR, -wz), new THREE.Vector3(xf, s.wheelR, wz),
    new THREE.Vector3(xr, s.wheelR, -wz), new THREE.Vector3(xr, s.wheelR, wz),
  ].map(map);
  return {
    style: s,
    parts,
    wheelPositions,
    headlightPositions: headlightPositions.map(map),
    taillightPositions: taillightPositions.map(map),
    exhaustPositions: exhaustPositions.map(map),
    labelHeight: s.roofH + 0.9,
  };
}

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildWheel(s: CarStyle): WheelParts {
  const R = s.wheelR, tw = s.tireWidth, rr = R * 0.7;
  // lastik: profil döndürme (eksen Y), sonra X eksenine çevir
  const pts = [
    new THREE.Vector2(rr, -tw / 2 + 0.01), new THREE.Vector2(R - 0.035, -tw / 2),
    new THREE.Vector2(R - 0.005, -tw / 2 + 0.035), new THREE.Vector2(R, 0),
    new THREE.Vector2(R - 0.005, tw / 2 - 0.035), new THREE.Vector2(R - 0.035, tw / 2),
    new THREE.Vector2(rr, tw / 2 - 0.01),
  ];
  const tire = new THREE.LatheGeometry(pts, 28);
  tire.rotateZ(Math.PI / 2);

  // jant: dış yüz +x tarafında
  const rimParts: THREE.BufferGeometry[] = [];
  const barrel = new THREE.CylinderGeometry(rr, rr, tw - 0.03, 24, 1, true);
  barrel.rotateZ(Math.PI / 2);
  rimParts.push(barrel);
  const lip = new THREE.TorusGeometry(rr - 0.01, 0.014, 6, 24);
  lip.rotateY(Math.PI / 2);
  lip.translate(tw / 2 - 0.02, 0, 0);
  rimParts.push(lip);
  const hub = new THREE.CylinderGeometry(0.07, 0.08, 0.05, 12);
  hub.rotateZ(Math.PI / 2);
  hub.translate(tw / 2 - 0.04, 0, 0);
  rimParts.push(hub);
  const n = s.rimSpokes;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(0.035, rr - 0.06, n > 6 ? 0.03 : 0.055);
    spoke.translate(tw / 2 - 0.045, (rr - 0.06) / 2 + 0.05, 0);
    spoke.rotateX(a);
    rimParts.push(spoke);
  }
  // iç disk (koyu görünmesi için hafif içeride)
  const disk = new THREE.CircleGeometry(rr - 0.01, 24);
  disk.rotateY(Math.PI / 2);
  disk.translate(-0.02, 0, 0);
  rimParts.push(disk);
  const nonIdx = rimParts.map((g) => {
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    return g.index ? g.toNonIndexed() : g;
  });
  const rim = mergeGeometries(nonIdx, false)!;
  return { tire, rim };
}

export class CarFactory {
  private templates = new Map<CarModelId, CarTemplate>();
  private wheels = new Map<CarModelId, WheelParts>();
  private paintCache = new Map<string, THREE.Material>();
  readonly materials: Record<Exclude<PartKey, 'paint' | 'accent' | 'caliper'>, THREE.Material> & {
    tire: THREE.Material; caliper: Map<number, THREE.Material>; rim: Map<number, THREE.Material>;
  };
  private accentCache = new Map<number, THREE.Material>();
  physicalPaint = true;
  /** Gerçekçi GLB araç (yüklendiyse) */
  real: CarTemplate | null = null;
  private realKeep = new Map<string, THREE.Material>();
  private realLoading: Promise<boolean> | null = null;
  readonly extra = {
    paint2: new THREE.MeshPhysicalMaterial({ color: 0x0b0b0d, metalness: 0.4, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }),
    signal: new THREE.MeshStandardMaterial({ color: 0x6b3a00, emissive: 0xff8a00, emissiveIntensity: 1.4 }),
  };

  loadReal(url: string): Promise<boolean> {
    this.realLoading ??= loadRealCar(url).then(({ template, keepMaterials }) => {
      this.real = template;
      this.realKeep = keepMaterials;
      return true;
    }).catch((e) => { console.warn('Gerçekçi araç modeli yüklenemedi, prosedürel modeller kullanılacak:', e); return false; });
    return this.realLoading;
  }

  /** Gerçek modelin standart dışı parçaları için malzeme */
  realMaterial(key: string): THREE.Material | null {
    if (key === 'paint2') return this.extra.paint2;
    if (key === 'signal') return this.extra.signal;
    if (key === 'tire') return this.materials.tire;
    return this.realKeep.get(key) ?? null;
  }

  constructor() {
    this.materials = {
      glass: new THREE.MeshStandardMaterial({ color: 0x0a0d12, metalness: 0.9, roughness: 0.04, envMapIntensity: 1.4 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x0e0f11, metalness: 0.2, roughness: 0.55 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xe8ebef, metalness: 1, roughness: 0.12 }),
      headlight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf3ff, emissiveIntensity: 2.2 }),
      taillight: new THREE.MeshStandardMaterial({ color: 0x7a0008, emissive: 0xff1020, emissiveIntensity: 1.6, roughness: 0.3 }),
      deco: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
      decoPink: new THREE.MeshStandardMaterial({ color: 0xff8fb8, roughness: 0.5, emissive: 0x401020 }),
      tire: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.92, metalness: 0 }),
      caliper: new Map(),
      rim: new Map(),
    };
  }

  template(id: CarModelId | 'real'): CarTemplate {
    if (id === 'real') return this.real ?? this.template('csedan');
    let t = this.templates.get(id);
    if (!t) { t = buildBody(CAR_STYLES[id]); this.templates.set(id, t); }
    return t;
  }
  wheel(id: CarModelId | 'real'): WheelParts {
    if (id === 'real') id = 'csedan';
    let w = this.wheels.get(id);
    if (!w) { w = buildWheel(CAR_STYLES[id]); this.wheels.set(id, w); }
    return w;
  }

  paint(color: number, finish: 'metallic' | 'pearl' | 'matte' = 'metallic'): THREE.Material {
    const key = `${color}-${finish}-${this.physicalPaint}`;
    let m = this.paintCache.get(key);
    if (!m) {
      const roughness = finish === 'matte' ? 0.55 : 0.32;
      const metalness = finish === 'matte' ? 0.2 : 0.55;
      m = this.physicalPaint
        ? new THREE.MeshPhysicalMaterial({
          color, metalness, roughness,
          clearcoat: finish === 'matte' ? 0 : 1, clearcoatRoughness: 0.04,
          sheen: finish === 'pearl' ? 0.6 : 0, sheenColor: new THREE.Color(0xffd6f0),
        })
        : new THREE.MeshStandardMaterial({ color, metalness, roughness: roughness * 0.7 });
      this.paintCache.set(key, m);
    }
    return m;
  }
  accent(color: number) {
    let m = this.accentCache.get(color);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.4 }); this.accentCache.set(color, m); }
    return m;
  }
  rimMat(color: number) {
    let m = this.materials.rim.get(color);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, metalness: 0.95, roughness: 0.22 }); this.materials.rim.set(color, m); }
    return m;
  }
  caliperMat(color: number) {
    let m = this.materials.caliper.get(color);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.4 }); this.materials.caliper.set(color, m); }
    return m;
  }

  /** Düşük kalitede ucuz boya; değiştiğinde yeni araçlar yeni malzemeyi alır */
  setPhysicalPaint(on: boolean) { this.physicalPaint = on; }

  dispose() {
    for (const t of this.templates.values()) Object.values(t.parts).forEach((g) => g?.dispose());
    if (this.real) { Object.values(this.real.parts).forEach((g) => g?.dispose()); this.real.wheelParts?.forEach((w) => { w.tire.dispose(); w.rim.dispose(); }); }
    this.realKeep.forEach((m) => m.dispose());
    this.extra.paint2.dispose(); this.extra.signal.dispose();
    for (const w of this.wheels.values()) { w.tire.dispose(); w.rim.dispose(); }
    for (const m of this.paintCache.values()) m.dispose();
    for (const m of this.accentCache.values()) m.dispose();
    const mats = this.materials;
    [mats.glass, mats.trim, mats.chrome, mats.headlight, mats.taillight, mats.deco, mats.decoPink, mats.tire].forEach((m) => m.dispose());
    mats.rim.forEach((m) => m.dispose());
    mats.caliper.forEach((m) => m.dispose());
    this.templates.clear(); this.wheels.clear(); this.paintCache.clear();
  }
}
