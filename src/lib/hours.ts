// The "Hours you work in a week" setting, behind "About 3.5 hours of your work."

/** The most hours a week the setting takes. */
export const MAX_HOURS_PER_WEEK = 100;

/**
 * Hours typed into the setting ("40", "37.5" or "37,5"), or null when it isn't a number above 0 and up
 * to 100, so the caller can say so instead of quietly saving 40 or 100.
 */
export function parseHoursPerWeek(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const h = Number(s);
  return Number.isFinite(h) && h > 0 && h <= MAX_HOURS_PER_WEEK ? h : null;
}
