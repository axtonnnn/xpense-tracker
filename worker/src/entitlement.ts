// Who may use which AI feature: Pro subscribers (checked with RevenueCat on the server, so a
// modified app can't unlock it), plus a small free trial of receipt scans for everyone else. Until
// payments are on (PAYMENTS = "on"), every signed-in account has every feature within the monthly limits.
import type { KeyStatus } from './ai/claude';
import type { Env } from './env';

export type Feature = 'scan' | 'check' | 'review';

export type Access =
  | { ok: true; plan: 'pro' | 'trial'; trialUsed: number }
  | { ok: false; status: 402 | 429 | 503; code: string; message: string };

export const ENTITLEMENT = 'pro';
const PRO_CACHE_TTL = 600; // seconds; only "is Pro" is cached so a new purchase works immediately
const MONTH_TTL = 60 * 60 * 24 * 40;

/** Fair-use caps per Pro account per calendar month (override with the PRO_MONTHLY_* vars). */
const DEFAULT_CAPS: Record<Feature, number> = { scan: 300, check: 300, review: 30 };

const DEFAULT_TRIAL_SCANS = 3;

/**
 * A count from a [vars] setting: a whole number of 0 or more. Anything else (blank, "three", "-1", "2.5")
 * falls back to the default. Number() alone turns "" into 0 (every Pro request refused) and "three" into
 * NaN (`used >= NaN` is never true, so free scans would never run out).
 */
export function countVar(raw: string | undefined, fallback: number): number {
  const s = raw?.trim() ?? '';
  return /^\d+$/.test(s) ? Number(s) : fallback;
}

export function monthlyCap(env: Env, feature: Feature): number {
  const raw = { scan: env.PRO_MONTHLY_SCANS, check: env.PRO_MONTHLY_CHECKS, review: env.PRO_MONTHLY_REVIEWS }[feature];
  return countVar(raw, DEFAULT_CAPS[feature]);
}

export const trialLimit = (env: Env) => countVar(env.FREE_TRIAL_SCANS, DEFAULT_TRIAL_SCANS);

/** Whether Xpense Pro is on sale. Off (the default), nobody needs Pro and RevenueCat isn't used. */
/** Whether the AI features are on (AI isn't "off"). */
export const aiOn = (env: Env) => !/^(off|false|0)$/i.test(env.AI?.trim() ?? '');

export const paymentsOn = (env: Env) => /^(on|true|1)$/i.test(env.PAYMENTS?.trim() ?? '');
const trialKey = (id: string) => `trial:${id}`;
const usageKey = (id: string, feature: Feature, now: Date) => `usage:${id}:${now.toISOString().slice(0, 7)}:${feature}`;

async function readCount(env: Env, key: string): Promise<number> {
  const n = Number(await env.USAGE.get(key));
  return Number.isFinite(n) ? n : 0;
}

export async function isPro(env: Env, userId: string, fetchImpl: typeof fetch, now: Date): Promise<boolean> {
  if (env.ALLOW_ALL_PRO === 'true') return true;
  const cacheKey = `pro:${userId}`;
  if ((await env.USAGE.get(cacheKey)) === '1') return true;
  if (!env.REVENUECAT_SECRET_KEY) return false;

  const res = await fetchSubscriber(env, fetchImpl, userId);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`RevenueCat responded ${res.status}`);
  const data = (await res.json()) as {
    subscriber?: { entitlements?: Record<string, { expires_date: string | null } | undefined> };
  };
  const ent = data.subscriber?.entitlements?.[ENTITLEMENT];
  const active = !!ent && (ent.expires_date === null || Date.parse(ent.expires_date) > now.getTime());
  if (active) await env.USAGE.put(cacheKey, '1', { expirationTtl: PRO_CACHE_TTL });
  return active;
}

const fetchSubscriber = (env: Env, fetchImpl: typeof fetch, appUserId: string) =>
  fetchImpl(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { Authorization: `Bearer ${env.REVENUECAT_SECRET_KEY}`, Accept: 'application/json' },
  });

/** Confirms RevenueCat accepts our secret key (for /health?deep=1). It only looks up a test customer. */
export async function checkRevenueCatKey(env: Env, fetchImpl: typeof fetch): Promise<KeyStatus | 'missing'> {
  if (!env.REVENUECAT_SECRET_KEY) return 'missing';
  try {
    const res = await fetchSubscriber(env, fetchImpl, 'xpense-key-check');
    return res.ok ? 'ok' : res.status === 401 || res.status === 403 ? 'invalid' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

export async function checkAccess(
  env: Env,
  userId: string,
  feature: Feature,
  deps: { fetchImpl: typeof fetch; now: Date },
): Promise<Access> {
  let pro = !paymentsOn(env);
  let storeDown = false;
  if (!pro) {
    try {
      pro = await isPro(env, userId, deps.fetchImpl, deps.now);
    } catch (e) {
      console.error('[entitlement]', e);
      storeDown = true;
    }
  }

  if (pro) {
    const used = await readCount(env, usageKey(userId, feature, deps.now));
    if (used >= monthlyCap(env, feature)) {
      return {
        ok: false,
        status: 429,
        code: 'monthly_limit',
        message: 'You’ve reached this month’s fair-use limit for this AI feature. It resets on the 1st.',
      };
    }
    return { ok: true, plan: 'pro', trialUsed: 0 };
  }

  // Free trial scans don't depend on RevenueCat, so they keep working through a RevenueCat outage.
  // Anything that needs Pro waits until the subscription can be confirmed.
  const unavailable: Access = { ok: false, status: 503, code: 'store_unavailable', message: 'Couldn’t confirm your subscription. Please try again shortly.' };
  if (feature !== 'scan') {
    return storeDown ? unavailable : { ok: false, status: 402, code: 'needs_pro', message: 'This AI feature is part of Xpense Pro.' };
  }
  const trialUsed = await readCount(env, trialKey(userId));
  if (trialUsed >= trialLimit(env)) {
    return storeDown
      ? unavailable
      : {
          ok: false,
          status: 402,
          code: 'trial_used',
          message: `You’ve used your free AI scans. Xpense Pro includes up to ${monthlyCap(env, 'scan')} a month.`,
        };
  }
  return { ok: true, plan: 'trial', trialUsed };
}

/**
 * Forgets an account: its usage counters, cached Pro status and its RevenueCat customer record.
 * (An App Store subscription itself is cancelled by the person in their Apple account.)
 * Runs after the sign-in is gone, so it never throws: one failed step mustn't stop the other, or tell
 * the person their account wasn't deleted when it was.
 */
export async function forgetAccount(env: Env, userId: string, fetchImpl: typeof fetch): Promise<void> {
  const steps = await Promise.allSettled([forgetCounters(env, userId), forgetCustomer(env, userId, fetchImpl)]);
  for (const step of steps) {
    if (step.status === 'rejected') console.error('[account] cleanup failed for', userId, step.reason);
  }
}

async function forgetCounters(env: Env, userId: string): Promise<void> {
  for (const prefix of [`usage:${userId}:`, `trial:${userId}`, `pro:${userId}`]) {
    let cursor: string | undefined;
    do {
      const page = await env.USAGE.list({ prefix, cursor });
      await Promise.all(page.keys.map((k) => env.USAGE.delete(k.name)));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
}

async function forgetCustomer(env: Env, userId: string, fetchImpl: typeof fetch): Promise<void> {
  if (!env.REVENUECAT_SECRET_KEY) return;
  const res = await fetchImpl(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${env.REVENUECAT_SECRET_KEY}`, Accept: 'application/json' },
  });
  if (!res.ok && res.status !== 404) console.error('[account] RevenueCat delete failed for', userId, res.status);
}

/** Counts a successful AI call. Returns free scans left for trial users. */
export async function recordUsage(
  env: Env,
  userId: string,
  feature: Feature,
  access: Extract<Access, { ok: true }>,
  now: Date,
): Promise<{ trialRemaining: number | null }> {
  // A counter that can't be written (the Workers free plan allows 1,000 KV writes a day) must not cost
  // the person an answer that has already been paid for: it just goes uncounted.
  const put = (key: string, value: string, options?: { expirationTtl?: number }) =>
    env.USAGE.put(key, value, options).catch((e) => console.error('[usage] counter not saved', e));
  if (access.plan === 'trial') {
    // Read the counter again rather than trusting the count from checkAccess: a scan takes a while, so
    // another one may have finished (and been counted) since this one started. KV has no atomic
    // increment, so a few overlapping scans can still get in, but every one of them is counted.
    const used = (await readCount(env, trialKey(userId))) + 1;
    await put(trialKey(userId), String(used));
    return { trialRemaining: Math.max(0, trialLimit(env) - used) };
  }
  const key = usageKey(userId, feature, now);
  await put(key, String((await readCount(env, key)) + 1), { expirationTtl: MONTH_TTL });
  return { trialRemaining: null };
}
