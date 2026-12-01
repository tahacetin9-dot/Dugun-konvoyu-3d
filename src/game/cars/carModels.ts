// Araç tarzı tanımları. Gerçek marka logosu/adı kullanılmaz: modeller ilham alınan gövde
// oranlarıyla prosedürel olarak üretilir. Ekranda "tarzı" ifadesiyle gösterilir.

export type CarModelId = 'hatch' | 'msedan' | 'mcoupe' | 'csedan' | 'amg' | 'rs' | 'modified' | 'bride' | 'groom';

export interface CarStyle {
  id: CarModelId;
  label: string;
  length: number;
  width: number;
  wheelR: number;
  frontOH: number;
  rearOH: number;
  clearance: number;
  noseH: number;
  beltH: number;
  roofH: number;
  tailH: number;
  /** x konumları (arkadan öne, metre) */
  wsBase: number; // ön cam alt kenarı
  roofFront: number;
  roofRear: number;
  rearGlassBase: number; // arka cam alt kenarı
  trunkEnd: number; // bagaj kapağının bittiği nokta (arka)
  hoodBulge: number;
  grille: 'kidney' | 'kidneyTall' | 'wide' | 'hex' | 'slim' | 'pana';
  lights: 'angel' | 'strip' | 'sharp' | 'round';
  exhaust: 2 | 4;
  spoiler: 'none' | 'lip' | 'wing' | 'roof' | 'duck';
  rimSpokes: number;
  rimColor: number;
  caliperColor: number;
  wheelInset: number;
  tireWidth: number;
  accent?: number; // ızgara şeridi gibi vurgu rengi
  underglow?: number;
}

const base = {
  clearance: 0.15,
  wheelInset: 0.14,
  tireWidth: 0.26,
  hoodBulge: 0.03,
};

export const CAR_STYLES: Record<CarModelId, CarStyle> = {
  hatch: {
    ...base, id: 'hatch', label: 'Golf GTI tarzı hatchback',
    length: 4.29, width: 1.79, wheelR: 0.33, frontOH: 0.86, rearOH: 0.72,
    noseH: 0.74, beltH: 0.98, roofH: 1.45, tailH: 1.0,
    wsBase: 2.95, roofFront: 2.35, roofRear: 0.55, rearGlassBase: 0.22, trunkEnd: 0.12,
    grille: 'slim', lights: 'strip', exhaust: 2, spoiler: 'roof', rimSpokes: 5,
    rimColor: 0x2b2d31, caliperColor: 0xc8102e, accent: 0xd0021b,
  },
  msedan: {
    ...base, id: 'msedan', label: 'BMW M3 tarzı sedan',
    length: 4.79, width: 1.9, wheelR: 0.35, frontOH: 0.84, rearOH: 1.0,
    noseH: 0.72, beltH: 0.98, roofH: 1.42, tailH: 1.0,
    wsBase: 3.2, roofFront: 2.6, roofRear: 1.35, rearGlassBase: 0.95, trunkEnd: 0.12,
    grille: 'kidneyTall', lights: 'angel', exhaust: 4, spoiler: 'lip', rimSpokes: 10,
    rimColor: 0x1d1f22, caliperColor: 0x1e5eff, tireWidth: 0.29,
  },
  mcoupe: {
    ...base, id: 'mcoupe', label: 'BMW M4 tarzı coupe',
    length: 4.79, width: 1.89, wheelR: 0.35, frontOH: 0.84, rearOH: 1.0,
    noseH: 0.72, beltH: 0.96, roofH: 1.36, tailH: 0.99,
    wsBase: 3.2, roofFront: 2.5, roofRear: 1.55, rearGlassBase: 0.85, trunkEnd: 0.12,
    grille: 'kidneyTall', lights: 'angel', exhaust: 4, spoiler: 'duck', rimSpokes: 5,
    rimColor: 0xb8a36a, caliperColor: 0xc8102e, tireWidth: 0.3,
  },
  csedan: {
    ...base, id: 'csedan', label: 'Mercedes C Serisi tarzı sedan',
    length: 4.75, width: 1.82, wheelR: 0.34, frontOH: 0.85, rearOH: 1.03,
    noseH: 0.74, beltH: 0.99, roofH: 1.44, tailH: 1.01,
    wsBase: 3.15, roofFront: 2.55, roofRear: 1.25, rearGlassBase: 0.92, trunkEnd: 0.1,
    grille: 'wide', lights: 'sharp', exhaust: 2, spoiler: 'none', rimSpokes: 5,
    rimColor: 0xc9ccd1, caliperColor: 0x555555,
  },
  amg: {
    ...base, id: 'amg', label: 'Mercedes-AMG GT tarzı',
    length: 4.55, width: 1.94, wheelR: 0.36, frontOH: 0.85, rearOH: 0.92,
    noseH: 0.68, beltH: 0.9, roofH: 1.27, tailH: 0.92, clearance: 0.12,
    wsBase: 2.65, roofFront: 2.05, roofRear: 1.0, rearGlassBase: 0.45, trunkEnd: 0.1,
    hoodBulge: 0.06,
    grille: 'pana', lights: 'sharp', exhaust: 4, spoiler: 'duck', rimSpokes: 10,
    rimColor: 0x1d1f22, caliperColor: 0xffc400, tireWidth: 0.31,
  },
  rs: {
    ...base, id: 'rs', label: 'Audi RS Avant tarzı',
    length: 4.99, width: 1.95, wheelR: 0.36, frontOH: 0.95, rearOH: 1.06,
    noseH: 0.74, beltH: 0.99, roofH: 1.44, tailH: 1.04,
    wsBase: 3.3, roofFront: 2.7, roofRear: 0.4, rearGlassBase: 0.18, trunkEnd: 0.1,
    grille: 'hex', lights: 'strip', exhaust: 2, spoiler: 'roof', rimSpokes: 10,
    rimColor: 0x2b2d31, caliperColor: 0xc8102e, tireWidth: 0.3,
  },
  modified: {
    ...base, id: 'modified', label: 'Özel modifiyeli spor araba',
    length: 4.55, width: 1.98, wheelR: 0.36, frontOH: 0.86, rearOH: 0.95,
    noseH: 0.64, beltH: 0.88, roofH: 1.26, tailH: 0.92, clearance: 0.08,
    wsBase: 2.85, roofFront: 2.25, roofRear: 1.25, rearGlassBase: 0.75, trunkEnd: 0.1,
    hoodBulge: 0.05,
    grille: 'hex', lights: 'sharp', exhaust: 4, spoiler: 'wing', rimSpokes: 6,
    rimColor: 0xffb400, caliperColor: 0x00e5ff, tireWidth: 0.32, underglow: 0x00e5ff,
  },
  bride: {
    ...base, id: 'bride', label: 'Gelin arabası (lüks sedan)',
    length: 5.18, width: 1.92, wheelR: 0.36, frontOH: 0.95, rearOH: 1.12,
    noseH: 0.76, beltH: 1.02, roofH: 1.5, tailH: 1.04,
    wsBase: 3.5, roofFront: 2.85, roofRear: 1.35, rearGlassBase: 1.02, trunkEnd: 0.1,
    grille: 'wide', lights: 'sharp', exhaust: 2, spoiler: 'none', rimSpokes: 10,
    rimColor: 0xd8dade, caliperColor: 0x777777,
  },
  groom: {
    ...base, id: 'groom', label: 'Damat arabası (lüks sedan)',
    length: 5.18, width: 1.92, wheelR: 0.36, frontOH: 0.95, rearOH: 1.12,
    noseH: 0.76, beltH: 1.02, roofH: 1.5, tailH: 1.04,
    wsBase: 3.5, roofFront: 2.85, roofRear: 1.35, rearGlassBase: 1.02, trunkEnd: 0.1,
    grille: 'wide', lights: 'sharp', exhaust: 2, spoiler: 'none', rimSpokes: 10,
    rimColor: 0x8a8d92, caliperColor: 0x555555,
  },
};

/** Gerçekçi fabrika boya renkleri */
export const PAINTS = [
  0xf4f5f7, // alp beyazı
  0x0c0d10, // safir siyahı
  0xa9adb3, // gümüş
  0x5d6168, // nardo/füme
  0x11295e, // derin mavi
  0x1d4fd8, // portimao mavisi
  0x9b0d16, // tornado kırmızısı
  0x1f3b2c, // ingiliz yeşili
  0xd8c13a, // sao paulo sarısı
  0xc45a15, // turuncu
  0x3b3f46, // antrasit
  0x6e1a2c, // bordo
];

/** Beğeniyle gelen araçlarda Golf ve BMW tarzlarını daha sık seç */
export const LIKE_MODEL_WEIGHTS: [CarModelId, number][] = [
  ['hatch', 30], ['msedan', 22], ['mcoupe', 16], ['csedan', 14], ['rs', 10], ['amg', 8],
];

export function pickWeighted<T>(items: [T, number][], rnd = Math.random): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rnd() * total;
  for (const [it, w] of items) { if ((r -= w) <= 0) return it; }
  return items[0][0];
}
