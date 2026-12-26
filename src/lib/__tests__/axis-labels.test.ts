import { describe, expect, it } from '@jest/globals';

import { currencySymbol, formatAxis } from '../money';

describe('formatAxis keeps chart labels short at every size', () => {
  it('shows amounts under a thousand whole', () => {
    expect(formatAxis(95_000, 'USD')).toBe('$950');
    expect(formatAxis(0, 'USD')).toBe('$0');
  });

  it('counts thousands in k', () => {
    expect(formatAxis(100_000, 'USD')).toBe('$1k');
    expect(formatAxis(125_000, 'USD')).toBe('$1.3k');
    expect(formatAxis(1_250_000, 'USD')).toBe('$13k');
    expect(formatAxis(25_000_000, 'USD')).toBe('$250k');
  });

  it('counts millions in M, not thousands of k', () => {
    // ₦1,500,000: a month's pay in naira, which used to read "₦1500k".
    expect(formatAxis(150_000_000, 'NGN')).toBe(`${currencySymbol('NGN')}1.5M`);
    expect(formatAxis(100_000_000, 'USD')).toBe('$1M');
    expect(formatAxis(150_000_000, 'USD')).toBe('$1.5M');
    expect(formatAxis(1_200_000_000, 'USD')).toBe('$12M');
  });

  it('never shows "1000k" just under a million', () => {
    expect(formatAxis(99_960_000, 'USD')).toBe('$1M');
    expect(formatAxis(99_940_000, 'USD')).toBe('$999k');
  });

  it('never shows "$1,000" just under a thousand', () => {
    expect(formatAxis(99_960, 'USD')).toBe('$1k');
    expect(formatAxis(99_940, 'USD')).toBe('$999');
  });

});
