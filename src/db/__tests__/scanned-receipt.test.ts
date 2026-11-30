// Saving a reviewed scan: what the review screen shows is what gets saved.
import { describe, expect, it, jest } from '@jest/globals';

import type { ReceiptResult } from '../../../shared/schemas';
import { draftFromAI } from '@/lib/receipt';
import { migrate } from '../migrate';
import { getTransaction, saveScannedReceipt } from '../transactions';
import { nodeDatabase } from '@/test/node-db';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('@/lib/files', () => ({ deleteReceiptImage: jest.fn() }));

const scan: ReceiptResult = {
  is_financial_document: true,
  doc_type: 'receipt',
  merchant: 'Corner Market',
  date: '2026-10-20',
  due_date: null,
  currency: 'USD',
  subtotal: 25,
  tax: 0,
  tip: null,
  total: 25,
  category: 'shopping',
  necessity: 'need',
  items: [
    { name: 'Milk', quantity: 1, total_price: 20, category: 'groceries', necessity: 'need', reason: '' },
    { name: 'Mug', quantity: 1, total_price: 5, category: 'shopping', necessity: 'want', reason: '' },
  ],
  confidence: 'high',
  notes: null,
};

async function save(category?: string) {
  const db = nodeDatabase();
  await migrate(db);
  const draft = draftFromAI(scan, { currency: 'USD', today: '2026-10-23' });
  const id = await saveScannedReceipt(db, category ? { ...draft, category } : draft, null, '{}');
  return getTransaction(db, id);
}

describe('saveScannedReceipt', () => {
  it('saves the category shown on the review screen when it is left alone', async () => {
    expect((await save())?.tx.category).toBe('groceries');
  });

  it('keeps a category the person picked, even when the items say otherwise', async () => {
    expect((await save('gifts'))?.tx.category).toBe('gifts');
  });
});
