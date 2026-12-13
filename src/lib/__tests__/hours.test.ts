import { describe, expect, it } from '@jest/globals';

import { parseHoursPerWeek } from '../hours';

describe('parseHoursPerWeek', () => {
  it('reads whole and part hours, with a dot or a comma', () => {
    expect(parseHoursPerWeek('40')).toBe(40);
    expect(parseHoursPerWeek(' 25 ')).toBe(25);
    expect(parseHoursPerWeek('37.5')).toBe(37.5);
    expect(parseHoursPerWeek('37,5')).toBe(37.5);
    expect(parseHoursPerWeek('100')).toBe(100);
    expect(parseHoursPerWeek('.5')).toBe(0.5);
  });

  it('turns down a typo, nothing, zero or a minus instead of saving 40', () => {
    expect(parseHoursPerWeek('')).toBeNull();
    expect(parseHoursPerWeek('   ')).toBeNull();
    expect(parseHoursPerWeek('abc')).toBeNull();
    expect(parseHoursPerWeek('4o')).toBeNull();
    expect(parseHoursPerWeek('0')).toBeNull();
    expect(parseHoursPerWeek('-20')).toBeNull();
    expect(parseHoursPerWeek('1e2')).toBeNull();
    expect(parseHoursPerWeek('37.5.1')).toBeNull();
  });

  it('turns down more than 100 hours instead of quietly saving 100', () => {
    expect(parseHoursPerWeek('101')).toBeNull();
    expect(parseHoursPerWeek('400')).toBeNull();
  });
});
