import * as THREE from 'three';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}

let glowTex: THREE.Texture | null = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const [c, g] = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

let blobTex: THREE.Texture | null = null;
export function blobShadowTexture() {
  if (blobTex) return blobTex;
  const [c, g] = canvas(64, 128);
  const gr = g.createRadialGradient(32, 64, 4, 32, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.5)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.save(); g.scale(1, 1);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
  g.restore();
  blobTex = new THREE.CanvasTexture(c);
  return blobTex;
}

const emojiCache = new Map<string, THREE.Texture>();
export function emojiTexture(emoji: string, size = 128) {
  const k = emoji + size;
  let t = emojiCache.get(k);
  if (t) return t;
  const [c, g] = canvas(size, size);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${Math.floor(size * 0.8)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.fillText(emoji, size / 2, size / 2 + size * 0.05);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  emojiCache.set(k, t);
  return t;
}

export type LabelStyle = 'normal' | 'follower' | 'leader' | 'bride' | 'gift';
const LABEL_COLORS: Record<LabelStyle, [string, string]> = {
  normal: ['rgba(12,14,20,0.78)', '#ffffff'],
  follower: ['rgba(124,58,237,0.92)', '#ffffff'],
  leader: ['rgba(234,179,8,0.95)', '#1b1300'],
  bride: ['rgba(255,255,255,0.95)', '#c2185b'],
  gift: ['rgba(236,72,153,0.92)', '#ffffff'],
};

/** Kullanıcı adı etiketi (her araç için bir doku; araç kaldırılınca dispose edilir) */
export function labelTexture(text: string, style: LabelStyle) {
  const [c, g] = canvas(512, 128);
  const [bg, fg] = LABEL_COLORS[style];
  g.font = '700 54px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  const tw = Math.min(480, g.measureText(text).width + 56);
  const x = (512 - tw) / 2;
  g.fillStyle = bg;
  const r = 40;
  g.beginPath();
  g.roundRect(x, 18, tw, 88, r);
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.stroke();
  g.fillStyle = fg;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let t = text;
  while (g.measureText(t).width > 440 && t.length > 3) t = t.slice(0, -2) + '…';
  g.fillText(t, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

export function makeCanvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const [c, g] = canvas(w, h);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
