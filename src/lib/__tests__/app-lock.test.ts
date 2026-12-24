import { describe, expect, it } from '@jest/globals';

import { lockedAfterSetting } from '../app-lock';

describe('lockedAfterSetting', () => {
  it('stays locked when the app opens with the lock already on', () => {
    expect(lockedAfterSetting(undefined, true, true)).toBe(true);
  });

  it('does not lock (or ask for Face ID again) right after the lock is turned on in Settings', () => {
    expect(lockedAfterSetting(false, true, true)).toBe(false);
  });

  it('keeps the current state when nothing changed', () => {
    expect(lockedAfterSetting(true, true, true)).toBe(true);
    expect(lockedAfterSetting(true, true, false)).toBe(false);
    expect(lockedAfterSetting(undefined, false, true)).toBe(true);
  });
});
