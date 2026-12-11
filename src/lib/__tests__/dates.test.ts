import { describe, expect, it } from '@jest/globals';

import { dayHeading, formatDay } from '../dates';

const NOW = '2026-12-12';

describe('formatDay', () => {
  it('leaves the year off a day from this year', () => {
    expect(formatDay('2026-03-04', { day: 'numeric', month: 'short' }, NOW)).not.toMatch(/2026/);
    expect(formatDay('2026-12-12', { weekday: 'long', day: 'numeric', month: 'long' }, NOW)).not.toMatch(/2026/);
  });

  it('adds the year to a day from an earlier year', () => {
    expect(formatDay('2025-12-12', { day: 'numeric', month: 'short' }, NOW)).toMatch(/2025/);
    expect(formatDay('2025-12-12', { weekday: 'long', day: 'numeric', month: 'long' }, NOW)).toMatch(/2025/);
    expect(formatDay('2025-12-31', undefined, NOW)).toMatch(/2025/);
  });

  it('keeps upcoming days next year short (a bill due in January reads "Fri, Jan 1")', () => {
    expect(formatDay('2027-01-01', { weekday: 'short', day: 'numeric', month: 'short' }, NOW)).not.toMatch(/2027/);
  });

  it('never adds a year to labels without a month', () => {
    expect(formatDay('2025-12-12', { weekday: 'long' }, NOW)).not.toMatch(/2025/);
    expect(formatDay('2025-12-12', { weekday: 'short', day: 'numeric' }, NOW)).not.toMatch(/2025/);
  });

  it('respects a year the caller already asked for', () => {
    expect(formatDay('2026-03-04', { day: 'numeric', month: 'short', year: 'numeric' }, NOW)).toMatch(/2026/);
  });
});

describe('dayHeading', () => {
  it('stays "weekday day" for an old day (the month and year are shown above the list)', () => {
    expect(dayHeading('2025-12-12', NOW)).not.toMatch(/2025/);
  });
});
