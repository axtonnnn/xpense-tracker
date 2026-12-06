// Repeating bills booked on the device: the day of the month a repeat is pinned to.
import { describe, expect, it, jest } from '@jest/globals';

import { migrate } from '../migrate';
import { addRecurring, applyDueRecurring, setRecurringActive } from '../recurring';
import { nodeDatabase } from '@/test/node-db';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

async function bookedDates(anchorOn?: string) {
  const db = nodeDatabase();
  await migrate(db);
  const bill = { type: 'expense' as const, label: 'Rent', amountCents: 120000, category: 'housing', necessity: 'need' as const, cadence: 'monthly' as const };
  // A bill due Jan 31, already saved, set to repeat from next month (as the scan review does).
  await addRecurring(db, { ...bill, startOn: '2026-02-28', anchorOn });
  await applyDueRecurring(db, '2026-05-31', 'USD');
  const rows = await db.getAllAsync<{ occurred_on: string }>('SELECT occurred_on FROM transactions ORDER BY occurred_on');
  return rows.map((r) => r.occurred_on);
}

describe('addRecurring', () => {
  it('keeps a bill due on the 31st on the last day of each month', async () => {
    expect(await bookedDates('2026-01-31')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  });

  it('pins the repeat to its first date when no other day is given', async () => {
    expect(await bookedDates()).toEqual(['2026-02-28', '2026-03-28', '2026-04-28', '2026-05-28']);
  });
});

describe('setRecurringActive', () => {
  async function pausedRent() {
    const db = nodeDatabase();
    await migrate(db);
    const id = await addRecurring(db, {
      type: 'expense',
      label: 'Rent',
      amountCents: 120000,
      category: 'housing',
      necessity: 'need',
      cadence: 'monthly',
      startOn: '2026-03-01',
    });
    await applyDueRecurring(db, '2026-03-01', 'USD');
    await setRecurringActive(db, id, false, 'USD', '2026-03-02');
    const booked = async () =>
      (await db.getAllAsync<{ occurred_on: string }>('SELECT occurred_on FROM transactions ORDER BY occurred_on')).map((r) => r.occurred_on);
    const nextOn = async () => (await db.getFirstAsync<{ next_on: string }>('SELECT next_on FROM recurring WHERE id = ?', id))?.next_on;
    return { db, id, booked, nextOn };
  }

  it('books a resumed repeat that is due today straight away', async () => {
    const { db, id, booked, nextOn } = await pausedRent();
    await setRecurringActive(db, id, true, 'USD', '2026-05-01');
    // April was missed while paused and stays unbooked; May's rent, due today, is booked now.
    expect(await booked()).toEqual(['2026-03-01', '2026-05-01']);
    expect(await nextOn()).toBe('2026-06-01');
  });

  it('books nothing when the resumed repeat is next due later', async () => {
    const { db, id, booked, nextOn } = await pausedRent();
    await setRecurringActive(db, id, true, 'USD', '2026-05-15');
    expect(await booked()).toEqual(['2026-03-01']);
    expect(await nextOn()).toBe('2026-06-01');
  });

  it('books nothing when pausing', async () => {
    const { booked, nextOn } = await pausedRent();
    expect(await booked()).toEqual(['2026-03-01']);
    expect(await nextOn()).toBe('2026-04-01');
  });
});
