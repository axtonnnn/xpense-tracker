import { describe, expect, it } from '@jest/globals';

import type { Tx } from '@/db/transactions';
import { toCSV } from '../csv';

const tx = (over: Partial<Tx> = {}): Tx => ({
  id: 't1',
  type: 'expense',
  amount_cents: 1250,
  need_cents: 1250,
  want_cents: 0,
  currency: 'USD',
  merchant: 'Corner Shop',
  note: null,
  category: 'groceries',
  occurred_on: '2026-10-31',
  source: 'manual',
  receipt_id: null,
  recurring_id: null,
  created_at: '',
  updated_at: '',
  ...over,
});

const row = (over: Partial<Tx>) => toCSV([tx(over)]).split('\n').slice(1).join('\n');

describe('toCSV', () => {
  it('writes a header and one line per entry', () => {
    expect(toCSV([tx()])).toBe(
      '\uFEFFdate,type,amount,needs,wants,currency,category,merchant,note,source\n2026-10-31,expense,12.50,12.50,0.00,USD,groceries,Corner Shop,,manual',
    );
  });

  it('starts with a UTF-8 byte-order mark so Excel keeps accents and symbols', () => {
    const out = toCSV([tx({ merchant: 'Café Señor', note: '€5 off' })]);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(out.slice(1).startsWith('date,type,')).toBe(true);
    expect(out).toContain(',Café Señor,€5 off,');
  });

  it('writes amounts in the currency\'s own decimals', () => {
    expect(row({ currency: 'JPY', amount_cents: 150000, need_cents: 100000, want_cents: 50000 })).toBe(
      '2026-10-31,expense,1500,1000,500,JPY,groceries,Corner Shop,,manual',
    );
    expect(row({ currency: 'EUR', amount_cents: 1999, need_cents: 0, want_cents: 1999 })).toContain(',19.99,0.00,19.99,EUR,');
  });

  it('writes the header alone when there are no entries', () => {
    expect(toCSV([])).toBe('\uFEFFdate,type,amount,needs,wants,currency,category,merchant,note,source');
  });

  it('drops the prefix of a custom category', () => {
    expect(row({ category: 'custom:pets' })).toContain(',USD,pets,');
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(row({ merchant: 'Shop, "The"', note: 'a\nb' })).toContain(',"Shop, ""The""","a\nb",manual');
  });

  it.each(['=HYPERLINK("http://x.test","y")', '+1+1', '-1+1', '@SUM(A1)', '\t=1+1', '\r=1+1'])('keeps %j from running as a formula', (merchant) => {
    const out = row({ merchant });
    // The field, once any CSV quoting is removed, must start with the apostrophe.
    expect(out.split(',USD,groceries,')[1].replace(/^"/, '').startsWith("'")).toBe(true);
  });

  it('applies the same to notes', () => {
    expect(row({ note: '=1+1' })).toContain(",'=1+1,");
  });

  it('leaves ordinary text and plain numbers alone', () => {
    expect(row({ merchant: 'A=B Café' })).toContain(',A=B Café,');
    expect(row({ note: '-12.50' })).toContain(',-12.50,');
  });
});
