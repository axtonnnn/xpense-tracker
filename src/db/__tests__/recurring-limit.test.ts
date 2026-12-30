// The free plan's limit on repeating items, as the Tracker and the scan review check it.
import { describe, expect, it, jest } from '@jest/globals';

import { migrate } from '../migrate';
import { addRecurring, FREE_RECURRING_LIMIT, roomForRecurring, setRecurringActive } from '../recurring';
import { nodeDatabase } from '@/test/node-db';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

describe('roomForRecurring', () => {
  const bill = { type: 'expense' as const, label: 'Phone', amountCents: 3000, category: 'utilities', necessity: 'need' as const, cadence: 'monthly' as const, startOn: '2026-02-01' };

  it('lets the free plan keep up to the limit, and Pro any number', async () => {
    const db = nodeDatabase();
    await migrate(db);
    const ids: string[] = [];
    for (let i = 0; i < FREE_RECURRING_LIMIT; i++) {
      expect(await roomForRecurring(db, false)).toBe(true);
      ids.push(await addRecurring(db, bill));
    }
    expect(await roomForRecurring(db, false)).toBe(false);
    expect(await roomForRecurring(db, true)).toBe(true);
    // A paused repeat doesn't count against the limit.
    await setRecurringActive(db, ids[0], false);
    expect(await roomForRecurring(db, false)).toBe(true);
  });
});
