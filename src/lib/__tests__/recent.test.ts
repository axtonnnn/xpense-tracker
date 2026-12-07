import { describe, expect, it } from '@jest/globals';

import { recentDays, type RecentEntry } from '../recent';

let n = 0;
const tx = (occurred_on: string, amount_cents: number, type: RecentEntry['type'] = 'expense') => ({
  id: `t${n++}`,
  type,
  amount_cents,
  occurred_on,
});

describe('recentDays', () => {
  it("shows the whole day's total even when the list cuts the day short", () => {
    const txs = [
      tx('2026-12-08', 500),
      tx('2026-12-08', 300),
      tx('2026-12-08', 200),
      tx('2026-12-07', 1000),
      tx('2026-12-07', 2000),
      tx('2026-12-07', 4000),
      tx('2026-12-07', 8000),
    ];
    const days = recentDays(txs, '2026-12-08');
    expect(days.map((d) => [d.day, d.items.length, d.total])).toEqual([
      ['2026-12-08', 3, -1000],
      ['2026-12-07', 2, -15000],
    ]);
  });

  it('counts a busy today in full when it alone fills the list', () => {
    const txs = Array.from({ length: 7 }, () => tx('2026-12-08', 100));
    const days = recentDays(txs, '2026-12-08');
    expect(days).toHaveLength(1);
    expect(days[0].items).toHaveLength(5);
    expect(days[0].total).toBe(-700);
  });

  it('nets income against spending and leaves out future-dated entries', () => {
    const txs = [tx('2026-12-10', 9999), tx('2026-12-08', 250000, 'income'), tx('2026-12-08', 4000)];
    const days = recentDays(txs, '2026-12-08');
    expect(days).toEqual([{ day: '2026-12-08', items: [txs[1], txs[2]], total: 246000 }]);
  });

  it('returns nothing for no entries', () => {
    expect(recentDays([], '2026-12-08')).toEqual([]);
  });
});
