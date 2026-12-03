import { describe, expect, it } from '@jest/globals';

import { payStepError } from '../onboarding';

describe('payStepError', () => {
  it('lets both fields be left empty', () => {
    expect(payStepError({ pay: '', setAside: '', monthlyCents: null })).toBeNull();
    expect(payStepError({ pay: '  ', setAside: ' ', monthlyCents: null })).toBeNull();
  });

  it('accepts a normal pay and set-aside', () => {
    expect(payStepError({ pay: '3,000', setAside: '300', monthlyCents: 300000 })).toBeNull();
    expect(payStepError({ pay: '3000', setAside: '0', monthlyCents: 300000 })).toBeNull();
  });

  it('stops a pay that is not a number or is negative', () => {
    expect(payStepError({ pay: 'lots', setAside: '', monthlyCents: null })).toMatch(/pay as a number/);
    expect(payStepError({ pay: '-500', setAside: '', monthlyCents: -50000 })).toMatch(/pay as a number/);
  });

  it('stops a set-aside typo instead of saving it as 0', () => {
    expect(payStepError({ pay: '3000', setAside: 'fifty', monthlyCents: 300000 })).toMatch(/zero or more/);
    expect(payStepError({ pay: '3000', setAside: '.', monthlyCents: 300000 })).toMatch(/zero or more/);
  });

  it('stops a negative set-aside', () => {
    expect(payStepError({ pay: '', setAside: '-50', monthlyCents: null })).toMatch(/zero or more/);
  });

  it('stops setting aside more than a month of pay', () => {
    expect(payStepError({ pay: '1000', setAside: '1500', monthlyCents: 100000 })).toMatch(/more than you earn/);
  });
});
