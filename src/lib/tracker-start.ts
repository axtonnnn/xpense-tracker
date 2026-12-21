// The dashboard's "Start here" steps open the Tracker with its form ready for the step: your paycheck, or
// rent and bills. Pure, so it can be unit-tested (__tests__/tracker-start.test.ts).
import type { Necessity } from '../../shared/schemas';
import type { Cadence } from './recurring';

export type TrackerStart = { type: 'expense' | 'income'; category: string; necessity: Necessity; repeat: Cadence };

const STARTS: Record<TrackerStart['type'], TrackerStart> = {
  income: { type: 'income', category: 'salary', necessity: 'need', repeat: 'weekly' },
  expense: { type: 'expense', category: 'housing', necessity: 'need', repeat: 'monthly' },
};

/**
 * Link params for a step. The Tracker tab stays open and keeps its last params, so each tap carries its own
 * number (`tap`); without it, tapping the same step again would look like nothing new.
 */
export function startParams(type: TrackerStart['type'], tap = Date.now()): { type: string; tap: string } {
  return { type, tap: String(tap) };
}

/** What a tapped step sets the form to, or null when the params aren't from a step, or are one already `handled`. */
export function startFrom(params: { type?: string; tap?: string }, handled: string | null): { key: string; start: TrackerStart } | null {
  if (params.type !== 'income' && params.type !== 'expense') return null;
  const key = `${params.type}:${params.tap ?? ''}`;
  return key === handled ? null : { key, start: STARTS[params.type] };
}
