import { describe, expect, it } from '@jest/globals';

import { hourlyRateCents, hoursOfWork } from '../budget';
import { workTimeSentence, workTimeShort } from '../work-time';

const rate = hourlyRateCents(346667, 40); // ≈ $20/h
const at20 = (cents: number) => hoursOfWork(cents, rate) as number;

describe('work time for a price', () => {
  it('shows small prices in minutes, not "0.0 hours"', () => {
    expect(at20(50)).toBeLessThan(0.05); // the old one-decimal line read "About 0.0 hours of your work."
    expect(workTimeSentence(at20(50))).toBe('About 2 minutes of your work.');
    expect(workTimeShort(at20(50))).toBe('2 min');
    expect(workTimeSentence(at20(300))).toBe('About 9 minutes of your work.');
    expect(workTimeSentence(at20(35))).toBe('About 1 minute of your work.');
  });

  it('says less than a minute for a few cents', () => {
    expect(workTimeSentence(at20(10))).toBe('Less than a minute of your work.');
    expect(workTimeShort(at20(10))).toBe('<1 min');
  });

  it('keeps one decimal for a few hours, without a trailing ".0"', () => {
    expect(workTimeSentence(at20(5000))).toBe('About 2.5 hours of your work.');
    expect(workTimeShort(at20(5000))).toBe('2.5 h');
    expect(workTimeSentence(1)).toBe('About 1 hour of your work.');
    expect(workTimeSentence(0.999)).toBe('About 1 hour of your work.'); // 60 minutes is an hour
    expect(workTimeSentence(3)).toBe('About 3 hours of your work.');
  });

  it('uses whole hours from 10, never "10.0"', () => {
    expect(workTimeSentence(9.96)).toBe('About 10 hours of your work.');
    expect(workTimeShort(9.96)).toBe('10 h');
    expect(workTimeSentence(12.4)).toBe('About 12 hours of your work.');
  });
});
