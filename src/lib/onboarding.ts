// Checks behind the onboarding pay page. Pure so it can be unit-tested (__tests__/onboarding.test.ts).
import { parseAmount, parseOptionalAmount } from './money';

/**
 * What's wrong with the pay page, or null when it can be saved. Both fields may be left empty. Used by
 * "Continue" and by "Start" too, since in a build without AI the pay page is the last one.
 */
export function payStepError(input: { pay: string; setAside: string; monthlyCents: number | null }): string | null {
  if (input.pay.trim()) {
    const pay = parseAmount(input.pay);
    if (pay === null || pay < 0) return 'Write your pay as a number, or leave it empty for now.';
  }
  const setAside = parseOptionalAmount(input.setAside);
  if (setAside === null) return 'Write what you’ll set aside as zero or more, or leave it empty for now.';
  if (input.monthlyCents !== null && setAside > input.monthlyCents) return 'That’s more than you earn in a month.';
  return null;
}
