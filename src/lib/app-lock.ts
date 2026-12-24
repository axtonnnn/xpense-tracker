// When the app lock cover shows. Kept pure so it can be unit-tested (see components/LockGate.tsx).

/**
 * Whether the app should be locked after the "Lock with Face ID" setting is read or changes.
 * `previous` is the setting as last seen (undefined until settings first load).
 *
 * Turning the lock on in Settings already asks for Face ID, so the app stays open then: locking it at
 * once would cover the screen and ask a second time. Opening the app with the lock already on still locks.
 */
export function lockedAfterSetting(previous: boolean | undefined, enabled: boolean, locked: boolean): boolean {
  if (previous === false && enabled) return false;
  return locked;
}
