// "About 2.5 hours of your work": a price as time worked (hours from hoursOfWork in ./budget). Pure so it can be unit-tested.
//
// Small prices are under an hour, often a few minutes: a $3 coffee at $20/h is 0.15 hours, which one
// decimal place would round to "0.1 hours" or even "0.0 hours". Those read as minutes instead.

type Parts = { amount: string; unit: 'minute' | 'hour'; one: boolean } | null;

function parts(hours: number): Parts {
  if (!Number.isFinite(hours) || hours < 0) return null;
  const minutes = Math.round(hours * 60);
  if (minutes < 1) return null;
  if (minutes < 60) return { amount: String(minutes), unit: 'minute', one: minutes === 1 };
  // One decimal below 10 hours ("1.5"), whole hours from there ("12"); never "1.0" or "10.0".
  const rounded = hours < 9.95 ? Math.round(hours * 10) / 10 : Math.round(hours);
  return { amount: String(rounded), unit: 'hour', one: rounded === 1 };
}

/** The line under the amount: "About 5 minutes of your work.", "About 2.5 hours of your work." */
export function workTimeSentence(hours: number): string {
  const p = parts(hours);
  if (!p) return 'Less than a minute of your work.';
  return `About ${p.amount} ${p.unit}${p.one ? '' : 's'} of your work.`;
}

/** The short form for a figure: "<1 min", "5 min", "2.5 h". */
export function workTimeShort(hours: number): string {
  const p = parts(hours);
  if (!p) return '<1 min';
  return `${p.amount} ${p.unit === 'minute' ? 'min' : 'h'}`;
}
