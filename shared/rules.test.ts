import { describe, expect, it } from 'vitest';
import { EventRules } from './rules';
import { DEFAULT_CONFIG, type GameConfig, type LiveEvent } from './types';

function setup(patch: Partial<GameConfig> = {}) {
  const cfg = { ...DEFAULT_CONFIG, likeThreshold: 10, likeUserCooldownSec: 5, spawnIntervalMs: 1000, ...patch };
  const cars = new Set<string>();
  const rules = new EventRules(() => cfg, { hasCar: (u) => cars.has(u) });
  return { rules, cars, cfg };
}
const like = (user: string, count: number): LiveEvent => ({ kind: 'like', user, count, ts: 0, source: 'admin' });
const gift = (user: string, giftName: string, diamonds = 1, count = 1): LiveEvent =>
  ({ kind: 'gift', user, giftName, diamonds, count, ts: 0, source: 'admin' });

describe('EventRules', () => {
  it('tek tek beğenilerde eşik dolana kadar araba üretmez', () => {
    const { rules } = setup();
    for (let i = 0; i < 9; i++) rules.handle(like('ali', 1), i);
    expect(rules.queueLength).toBe(0);
    rules.handle(like('ali', 1), 10);
    expect(rules.queueLength).toBe(1);
    expect(rules.totalLikes).toBe(10);
  });

  it('kuyruk hız sınırlıdır', () => {
    const { rules } = setup();
    rules.handle(like('a', 10), 0);
    rules.handle(like('b', 10), 0);
    expect(rules.tick(0)).toHaveLength(1);
    expect(rules.tick(500)).toHaveLength(0);
    expect(rules.tick(1000)).toHaveLength(1);
  });

  it('bekleme süresi içinde aynı kullanıcı tekrar ödül almaz', () => {
    const { rules, cars } = setup();
    rules.handle(like('a', 10), 0);
    const [a] = rules.tick(0);
    expect(a.type).toBe('addCar');
    cars.add('a');
    expect(rules.handle(like('a', 10), 1000)).toEqual([]);
    expect(rules.handle(like('a', 10), 6000)).toEqual([{ type: 'honk', user: 'a' }]);
  });

  it('hediye eşleştirmesi ve elmas seviyeleri', () => {
    const { rules } = setup();
    expect(rules.handle(gift('x', 'Rose'), 0)[0]).toMatchObject({ type: 'rose' });
    expect(rules.handle(gift('x', 'donut'), 0)[0]).toMatchObject({ type: 'donut' });
    expect(rules.handle(gift('x', 'Bilinmeyen', 150), 0)[0]).toMatchObject({ type: 'big', level: 1 });
    expect(rules.handle(gift('x', 'Bilinmeyen', 500, 3), 0)[0]).toMatchObject({ type: 'big', level: 2 });
    expect(rules.handle(gift('x', 'Lion', 1), 0)[0]).toMatchObject({ type: 'big', level: 3 });
  });

  it('takipçi kuyruğun önüne girer', () => {
    const { rules } = setup();
    rules.handle(like('a', 10), 0);
    rules.handle({ kind: 'follow', user: 'f', ts: 0, source: 'admin' }, 0);
    expect(rules.tick(0)[0]).toMatchObject({ user: 'f', variant: 'follow' });
  });
});
