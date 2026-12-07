// The dashboard's "Recent" list: the latest few entries, grouped by day. Pure so it can be unit-tested.

export type RecentEntry = {
  type: 'expense' | 'income';
  amount_cents: number;
  occurred_on: string;
};

export type RecentDay<T> = { day: string; items: T[]; total: number };

const signed = (x: RecentEntry) => (x.type === 'income' ? x.amount_cents : -x.amount_cents);

/**
 * The latest `limit` entries up to `today`, grouped by day, newest first (`txs` must already be newest first).
 * Each day's total counts every entry on that day, not only the ones that made the cut, so it matches History.
 */
export function recentDays<T extends RecentEntry>(txs: T[], today: string, limit = 5): RecentDay<T>[] {
  const days: RecentDay<T>[] = [];
  for (const x of txs.filter((x) => x.occurred_on <= today).slice(0, limit)) {
    const last = days[days.length - 1];
    if (last?.day === x.occurred_on) last.items.push(x);
    else days.push({ day: x.occurred_on, items: [x], total: 0 });
  }
  for (const d of days) d.total = txs.reduce((s, x) => (x.occurred_on === d.day ? s + signed(x) : s), 0);
  return days;
}
