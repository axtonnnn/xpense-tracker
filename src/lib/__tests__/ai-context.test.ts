import { describe, expect, it } from '@jest/globals';

import { reviewRequest } from '../ai-context';
import type { MoneyTx } from '../budget';
import { addDays } from '../dates';

const exp = (on: string, need: number, want: number): MoneyTx => ({
  type: 'expense',
  amount_cents: need + want,
  need_cents: need,
  want_cents: want,
  occurred_on: on,
  category: 'groceries',
});

/** $10 on needs and $5 on wants every day from `from` to `to`. */
const everyDay = (from: string, to: string) => {
  const out: MoneyTx[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(exp(d, 1000, 500));
  return out;
};

const settings = { monthlyIncomeCents: 300000, savingsGoalCents: 0, hoursPerWeek: 40, savingFor: '', currency: 'USD' };

describe('reviewRequest', () => {
  it('compares this month so far with the same stretch of last month', () => {
    const txs = everyDay('2026-11-01', '2026-12-05');
    const req = reviewRequest({ txs, today: '2026-12-05', settings, goal: null });
    expect({ need: req.need, want: req.want }).toEqual({ need: 50, want: 25 });
    // Nov 1–5, not all of November (which would read as an 83% drop).
    expect(req.previous).toEqual({ need: 50, want: 25 });
  });

  it('matches day for day on the last day of a month (Nov 1–30 vs Oct 1–30)', () => {
    const txs = everyDay('2026-10-01', '2026-11-30');
    const req = reviewRequest({ txs, today: '2026-11-30', settings, goal: null });
    expect(req.previous).toEqual({ need: 300, want: 150 });
  });

  it('uses all of a shorter last month (Feb) late in a longer one', () => {
    const txs = everyDay('2026-02-01', '2026-03-31');
    const req = reviewRequest({ txs, today: '2026-03-31', settings, goal: null });
    expect(req.previous).toEqual({ need: 280, want: 140 });
  });

  it('has no previous when nothing was spent in that stretch last month', () => {
    const txs = [exp('2026-11-20', 1000, 0), ...everyDay('2026-12-01', '2026-12-05')];
    const req = reviewRequest({ txs, today: '2026-12-05', settings, goal: null });
    expect(req.previous).toBeNull();
  });
});
