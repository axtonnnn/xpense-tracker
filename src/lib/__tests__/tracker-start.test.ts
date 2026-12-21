import { describe, expect, it } from '@jest/globals';

import { startFrom, startParams } from '../tracker-start';

describe('Start here steps', () => {
  it('opens the paycheck step on repeating income', () => {
    expect(startFrom(startParams('income', 1), null)?.start).toEqual({ type: 'income', category: 'salary', necessity: 'need', repeat: 'weekly' });
  });

  it('opens the bills step on a repeating expense, also right after the paycheck step', () => {
    const pay = startFrom(startParams('income', 1), null)!;
    expect(startFrom(startParams('expense', 2), pay.key)?.start).toEqual({ type: 'expense', category: 'housing', necessity: 'need', repeat: 'monthly' });
  });

  it('answers a second tap on the same step, but each tap only once', () => {
    const first = startFrom(startParams('income', 1), null)!;
    expect(startFrom(startParams('income', 1), first.key)).toBeNull();
    expect(startFrom(startParams('income', 2), first.key)?.start.type).toBe('income');
  });

  it('leaves the form alone when the Tracker is opened any other way', () => {
    expect(startFrom({}, null)).toBeNull();
    expect(startFrom({ type: 'something' }, null)).toBeNull();
  });
});
