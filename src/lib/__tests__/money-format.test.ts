import { describe, expect, it } from '@jest/globals';

import { safeToSpend } from '../budget';
import { centsToInput, formatMoney, parseAmount, splitMoney } from '../money';
import { splitTotal } from '../receipt';

// ¥100,000 to spend with 3 days of the month left: about ¥33,333.33 a day, i.e. 3333333 "cents", not a whole yen.
const budgetPerDayFixture = safeToSpend({
  today: '2026-11-28',
  txs: [],
  expectedIncomeCents: 10_000_000,
  savingsGoalCents: 0,
  recurring: [],
}).perDay;

describe('formatMoney keeps each currency’s own decimals', () => {
  it('shows yen without decimals, even for amounts that are not whole yen', () => {
    expect(budgetPerDayFixture).toBe(3333333);
    expect(formatMoney(budgetPerDayFixture, 'JPY')).not.toMatch(/[.,]33$/);
    expect(formatMoney(budgetPerDayFixture, 'JPY')).toMatch(/33,333$/);
    const { need, want } = splitTotal({
      totalCents: 100000,
      necessity: 'want',
      items: [
        { totalCents: 30000, necessity: 'need' },
        { totalCents: 40000, necessity: 'want' },
      ],
    });
    expect(formatMoney(need, 'JPY')).toMatch(/429$/);
    expect(formatMoney(want, 'JPY')).toMatch(/571$/);
  });

  it('gives the yen hero amount no fraction', () => {
    expect(splitMoney(budgetPerDayFixture, 'JPY')).toMatchObject({ whole: '33,333', fraction: '' });
  });

  it('still shows cents for dollars and euros', () => {
    expect(formatMoney(123456, 'USD')).toBe('$1,234.56');
    expect(formatMoney(500, 'USD')).toBe('$5.00');
    expect(formatMoney(123456, 'EUR')).toMatch(/1,234\.56/);
    expect(splitMoney(72820, 'USD')).toMatchObject({ symbol: '$', whole: '728', fraction: '.20' });
  });

  it('keeps compact amounts whole', () => {
    expect(formatMoney(123456, 'USD', { compact: true })).toBe('$1,235');
  });
});

describe('centsToInput writes amount fields in each currency’s own decimals', () => {
  it('keeps two decimals with no currency or a two-decimal one', () => {
    expect(centsToInput(1250)).toBe('12.50');
    expect(centsToInput(1500, 'USD')).toBe('15.00');
    expect(centsToInput(1250, 'EUR')).toBe('12.50');
  });

  it('writes a whole yen amount without ".00"', () => {
    expect(centsToInput(150_000, 'JPY')).toBe('1500');
    expect(centsToInput(0, 'JPY')).toBe('0');
  });

  it('keeps the decimals of a yen amount that has them, so saving it unchanged keeps it', () => {
    expect(centsToInput(150_050, 'JPY')).toBe('1500.50');
  });

  it('never drops below the two decimals amounts are stored in (three-decimal dinar)', () => {
    expect(centsToInput(1234, 'KWD')).toBe('12.34');
  });

  it('falls back to two decimals for a code Intl does not know', () => {
    expect(centsToInput(1500, 'NOPE')).toBe('15.00');
  });

  it.each([
    [150_000, 'JPY'],
    [150_050, 'JPY'],
    [1250, 'USD'],
    [123_456_700, 'JPY'],
  ])('reads back as the same amount (%i %s)', (cents, currency) => {
    expect(parseAmount(centsToInput(cents, currency))).toBe(cents);
  });
});
