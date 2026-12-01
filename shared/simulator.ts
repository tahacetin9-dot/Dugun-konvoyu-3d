// Bağlantı yokken (ve panelden "Otomatik demo" açıksa) gerçekçi sahte olay üretir.
import type { LiveEvent } from './types';

const NAMES = ['ayse.k', 'mehmet_34', 'elif.dgn', 'burak.gti', 'zeynep__', 'emre.m3', 'selin.amg', 'can_rs6',
  'deniz.06', 'kerem35', 'merve.gelin', 'oguz.turbo', 'buse.x', 'hakan.drift', 'irem.lux', 'yusuf.pro',
  'ece.07', 'baris.m4', 'gizem.1', 'tolga.v8'];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export function randomEvent(): LiveEvent {
  const r = Math.random();
  const user = pick(NAMES);
  const ts = Date.now();
  if (r < 0.75) return { kind: 'like', user, count: 1 + Math.floor(Math.random() * 15), ts, source: 'simulator' };
  if (r < 0.83) return { kind: 'follow', user, ts, source: 'simulator' };
  const g = Math.random();
  const [giftName, diamonds] = g < 0.45 ? ['Rose', 1] : g < 0.7 ? ['Donut', 30] : g < 0.85 ? ['Rocket', 100]
    : g < 0.95 ? ['Galaxy', 1000] : ['Lion', 29999];
  return { kind: 'gift', user, giftName: giftName as string, diamonds: diamonds as number, count: 1, ts, source: 'simulator' };
}
