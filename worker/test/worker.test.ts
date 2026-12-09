import { describe, expect, it, vi } from 'vitest';

import type { ReceiptResult } from '../../shared/schemas';
import { AIError, type AIProvider } from '../src/ai/claude';
import type { Env, KV } from '../src/env';
import { createHandler } from '../src/index';

const USER = '3f2b8c1e-4d5a-4b6c-8e7f-0123456789ab';
const TOKEN = 'signed-in-token';
const NOW = new Date('2026-10-23T12:00:00Z');

const receipt: ReceiptResult = {
  is_financial_document: true,
  doc_type: 'receipt',
  merchant: 'Corner Market',
  date: '2026-10-22',
  due_date: null,
  currency: 'USD',
  subtotal: 10,
  tax: 1,
  tip: null,
  total: 11,
  category: 'groceries',
  necessity: 'need',
  items: [{ name: 'Bread', quantity: 1, total_price: 10, category: 'groceries', necessity: 'need', reason: 'Staple' }],
  confidence: 'high',
  notes: null,
};

class MemoryKV implements KV {
  store = new Map<string, string>();
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async put(key: string, value: string) {
    this.store.set(key, value);
  }
  async delete(key: string) {
    this.store.delete(key);
  }
  async list({ prefix }: { prefix: string }) {
    return { keys: [...this.store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
  }
}

function setup(
  opts: { pro?: boolean; rcStatus?: number; rcDown?: boolean; supabaseStatus?: number; supabaseDown?: boolean; ai?: Partial<AIProvider>; env?: Partial<Env>; keepaliveMs?: number } = {},
) {
  const kv = new MemoryKV();
  const env: Env = { ANTHROPIC_API_KEY: 'test', REVENUECAT_SECRET_KEY: 'rc_secret', PAYMENTS: 'on', USAGE: kv, ...opts.env };
  const ai: AIProvider = {
    scanReceipt: vi.fn(async () => receipt),
    checkPurchase: vi.fn(async () => ({ necessity: 'want' as const, verdict: 'wait' as const, reason: 'Nice to have.', cheaper_alternative: null, questions: [] })),
    monthlyReview: vi.fn(async () => ({ headline: 'Good month', summary: 'Fine.', tips: ['a', 'b', 'c'], safety_score: 70 })),
    checkKey: vi.fn(async () => 'ok' as const),
    ...opts.ai,
  };
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('supabase.co')) {
      if (opts.supabaseDown) throw new TypeError('Network connection lost.');
      return new Response('{}', { status: opts.supabaseStatus ?? 200 });
    }
    if (opts.rcDown) throw new TypeError('Network connection lost.');
    if (opts.rcStatus && opts.rcStatus !== 200) return new Response('{}', { status: opts.rcStatus });
    if (init?.method === 'DELETE') return Response.json({ app_user_id: USER });
    const entitlements = opts.pro ? { pro: { expires_date: '2027-01-01T00:00:00Z' } } : {};
    return Response.json({ subscriber: { entitlements } });
  }) as unknown as typeof fetch;
  // Stands in for the Supabase signature check (covered in auth.test.ts).
  const verify = vi.fn(async (token: string) => (token === TOKEN ? USER : null));
  const handle = createHandler({ ai: () => ai, verify, fetchImpl, now: () => NOW, keepaliveMs: opts.keepaliveMs });
  return { handle, env, kv, ai, fetchImpl };
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://xpense.example${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}`, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const read = async (res: Response): Promise<any> => res.json();

const scanBody = { image_base64: 'a'.repeat(200), media_type: 'image/jpeg', currency: 'USD', locale: 'en-US', today: '2026-10-23' };
const checkBody = { item: 'Headphones', price: 199, currency: 'USD' };
const reviewBody = { month: '2026-10', currency: 'USD', income: 1, spent: 1, need: 1, want: 0, savings_goal: 0, previous: null, categories: [] };

describe('request validation', () => {
  it('rejects requests without a valid sign-in', async () => {
    const { handle, env, ai } = setup();
    for (const auth of ['', 'Bearer nope', 'Basic abc']) {
      const res = await handle(post('/v1/scan', scanBody, { Authorization: auth }), env);
      expect(res.status).toBe(401);
      expect((await read(res)).error.code).toBe('signed_out');
    }
    expect(ai.scanReceipt).not.toHaveBeenCalled();
  });

  it('lets wrangler dev without Supabase use DEV_USER_ID', async () => {
    const { handle, env } = setup({ env: { DEV_USER_ID: 'dev-user' } });
    const res = await handle(post('/v1/scan', scanBody, { Authorization: '' }), env);
    expect(res.status).toBe(200);
    // …but never once Supabase is configured.
    const prod = setup({ env: { DEV_USER_ID: 'dev-user', SUPABASE_URL: 'https://abc.supabase.co' } });
    expect((await prod.handle(post('/v1/scan', scanBody, { Authorization: '' }), prod.env)).status).toBe(401);
  });

  it('rejects malformed and incomplete bodies', async () => {
    const { handle, env } = setup();
    expect((await handle(post('/v1/scan', '{not json'), env)).status).toBe(400);
    expect((await handle(post('/v1/scan', { ...scanBody, media_type: 'image/gif' }), env)).status).toBe(400);
  });

  it('rejects oversized photos with 413', async () => {
    const { handle, env, ai } = setup();
    const res = await handle(post('/v1/scan', { ...scanBody, image_base64: 'a'.repeat(4_100_000) }), env);
    expect(res.status).toBe(413);
    expect(ai.scanReceipt).not.toHaveBeenCalled();
  });

  it('404s unknown routes and answers health checks', async () => {
    const { handle, env } = setup();
    expect((await handle(post('/v1/nope', {}), env)).status).toBe(404);
    expect((await handle(new Request('https://xpense.example/health'), env)).status).toBe(200);
  });
});

describe('free trial', () => {
  it('allows 3 scans, counts down, then returns 402', async () => {
    const { handle, env, ai } = setup();
    for (const left of [2, 1, 0]) {
      const res = await handle(post('/v1/scan', scanBody), env);
      expect(res.status).toBe(200);
      const json = await read(res);
      expect(json.trial_remaining).toBe(left);
      expect(json.receipt.merchant).toBe('Corner Market');
    }
    const blocked = await handle(post('/v1/scan', scanBody), env);
    expect(blocked.status).toBe(402);
    expect((await read(blocked)).error.code).toBe('trial_used');
    expect(ai.scanReceipt).toHaveBeenCalledTimes(3);
  });

  it('counts every scan when several run at the same time', async () => {
    // Scans take a while, so all three start before the first one finishes and is counted.
    const finish: (() => void)[] = [];
    const scanReceipt = vi.fn(() => new Promise<ReceiptResult>((resolve) => finish.push(() => resolve(receipt))));
    const { handle, env, kv } = setup({ ai: { scanReceipt } });
    const responses = [1, 2, 3].map(() => handle(post('/v1/scan', scanBody), env).then(read));
    await vi.waitFor(() => expect(finish).toHaveLength(3));
    const left: number[] = [];
    for (const [i, done] of finish.entries()) {
      done();
      left.push((await responses[i]).trial_remaining);
    }
    expect(left).toEqual([2, 1, 0]);
    expect(kv.store.get(`trial:${USER}`)).toBe('3');
    const blocked = await handle(post('/v1/scan', scanBody), env);
    expect(blocked.status).toBe(402);
    expect((await read(blocked)).error.code).toBe('trial_used');
  });

  it('does not use up the trial when the AI fails', async () => {
    const { handle, env, kv } = setup({
      ai: { scanReceipt: vi.fn(async () => Promise.reject(new AIError(422, 'ai_declined', 'Nope'))) },
    });
    const res = await handle(post('/v1/scan', scanBody), env);
    // AI answers stream (status 200 is sent first), so AI errors arrive in the body.
    expect(res.status).toBe(200);
    expect((await read(res)).error).toEqual({ code: 'ai_declined', message: 'Nope', status: 422 });
    expect(kv.store.get(`trial:${USER}`)).toBeUndefined();
  });

  it('does not use up the trial when the photo is not a receipt', async () => {
    const { handle, env, kv } = setup({ ai: { scanReceipt: vi.fn(async () => ({ ...receipt, is_financial_document: false, items: [] })) } });
    const json = await read(await handle(post('/v1/scan', scanBody), env));
    expect(json.receipt.is_financial_document).toBe(false);
    expect(json.trial_remaining).toBe(3);
    expect(kv.store.get(`trial:${USER}`)).toBeUndefined();
  });

  it('keeps buy checks and reviews Pro-only', async () => {
    const { handle, env, ai } = setup();
    const res = await handle(post('/v1/check', checkBody), env);
    expect(res.status).toBe(402);
    expect(ai.checkPurchase).not.toHaveBeenCalled();
  });
});

describe('Pro', () => {
  it('confirms the entitlement with RevenueCat and caches it', async () => {
    const { handle, env, fetchImpl, kv } = setup({ pro: true });
    const first = await handle(post('/v1/check', checkBody), env);
    expect(first.status).toBe(200);
    expect((await read(first)).result.verdict).toBe('wait');
    await handle(post('/v1/check', checkBody), env);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(kv.store.get(`pro:${USER}`)).toBe('1');
  });

  it('does not touch the trial counter for Pro scans', async () => {
    const { handle, env, kv } = setup({ pro: true });
    const res = await handle(post('/v1/scan', scanBody), env);
    expect((await read(res)).trial_remaining).toBeNull();
    expect(kv.store.get(`trial:${USER}`)).toBeUndefined();
    expect(kv.store.get(`usage:${USER}:2026-10:scan`)).toBe('1');
  });

  it('treats an expired subscription as free', async () => {
    const { handle, env } = setup({ pro: false });
    expect((await handle(post('/v1/review', {}), env)).status).toBe(400);
    const res = await handle(
      post('/v1/review', { month: '2026-10', currency: 'USD', income: 1, spent: 1, need: 1, want: 0, savings_goal: 0, previous: null, categories: [] }),
      env,
    );
    expect(res.status).toBe(402);
  });

  it('enforces the monthly fair-use cap with 429', async () => {
    const { handle, env, kv } = setup({ pro: true, env: { PRO_MONTHLY_SCANS: '2' } });
    kv.store.set(`usage:${USER}:2026-10:scan`, '2');
    const res = await handle(post('/v1/scan', scanBody), env);
    expect(res.status).toBe(429);
    expect((await read(res)).error.code).toBe('monthly_limit');
  });

  it('fails closed with 503 when RevenueCat is down', async () => {
    const { handle, env, ai } = setup({ rcStatus: 500 });
    const res = await handle(post('/v1/check', checkBody), env);
    expect(res.status).toBe(503);
    expect(ai.checkPurchase).not.toHaveBeenCalled();
  });

  it('still allows free trial scans while RevenueCat is down', async () => {
    const { handle, env, kv } = setup({ rcStatus: 500 });
    const res = await handle(post('/v1/scan', scanBody), env);
    expect(res.status).toBe(200);
    expect((await read(res)).trial_remaining).toBe(2);
    expect(kv.store.get(`trial:${USER}`)).toBe('1');
  });

  it('says "try again" rather than "upgrade" when the trial is used up during an outage', async () => {
    const { handle, env, kv } = setup({ rcStatus: 500 });
    kv.store.set(`trial:${USER}`, '3');
    const res = await handle(post('/v1/scan', scanBody), env);
    expect(res.status).toBe(503);
    expect((await read(res)).error.code).toBe('store_unavailable');
  });
});

describe('limit settings', () => {
  it('falls back to 3 free scans when FREE_TRIAL_SCANS is not a number', async () => {
    for (const bad of ['three', '', '-1', '2.5']) {
      const { handle, env, kv } = setup({ env: { FREE_TRIAL_SCANS: bad } });
      kv.store.set(`trial:${USER}`, '3');
      const res = await handle(post('/v1/scan', scanBody), env);
      expect(res.status).toBe(402);
      expect((await read(res)).error.code).toBe('trial_used');
    }
  });

  it('honours FREE_TRIAL_SCANS = "0" (no free scans)', async () => {
    const { handle, env } = setup({ env: { FREE_TRIAL_SCANS: '0' } });
    expect((await handle(post('/v1/scan', scanBody), env)).status).toBe(402);
  });

  it('keeps the default Pro cap when a PRO_MONTHLY_* setting is blank or not a number', async () => {
    for (const bad of ['', 'lots']) {
      const { handle, env } = setup({ pro: true, env: { PRO_MONTHLY_CHECKS: bad } });
      const res = await handle(post('/v1/check', checkBody), env);
      expect(res.status).toBe(200);
      expect((await read(res)).result.verdict).toBe('wait');
    }
  });

  it('accepts a padded number', async () => {
    const { handle, env, kv } = setup({ pro: true, env: { PRO_MONTHLY_SCANS: ' 2 ' } });
    kv.store.set(`usage:${USER}:2026-10:scan`, '2');
    expect((await handle(post('/v1/scan', scanBody), env)).status).toBe(429);
  });
});

describe('usage counters', () => {
  it('still answers when the counter can’t be written (free plan daily write limit)', async () => {
    const { handle, env, kv } = setup({ env: { PAYMENTS: 'off' } });
    kv.put = async () => {
      throw new Error('KV put() limit exceeded for the day.');
    };
    const res = await handle(post('/v1/check', checkBody), env);
    expect(res.status).toBe(200);
    expect((await read(res)).result.verdict).toBe('wait');
  });
});

describe('payments off', () => {
  const off = { PAYMENTS: 'off', REVENUECAT_SECRET_KEY: undefined };

  it('gives every account scans past the trial, buy checks and reviews, without asking RevenueCat', async () => {
    const { handle, env, ai, fetchImpl } = setup({ env: off });
    for (let i = 0; i < 5; i++) {
      const res = await handle(post('/v1/scan', scanBody), env);
      expect(res.status).toBe(200);
      expect((await read(res)).trial_remaining).toBeNull();
    }
    expect((await handle(post('/v1/check', checkBody), env)).status).toBe(200);
    expect((await handle(post('/v1/review', reviewBody), env)).status).toBe(200);
    expect(ai.monthlyReview).toHaveBeenCalledTimes(1);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('is the default, and still applies the monthly limit', async () => {
    const { handle, env, kv } = setup({ env: { PAYMENTS: undefined, PRO_MONTHLY_CHECKS: '1' } });
    expect((await handle(post('/v1/check', checkBody), env)).status).toBe(200);
    expect((await handle(post('/v1/check', checkBody), env)).status).toBe(429);
    expect([...kv.store.keys()].some((k) => k.startsWith('trial:'))).toBe(false);
  });

  it('reports payments off on /health and skips the RevenueCat key check', async () => {
    const { handle, env, fetchImpl } = setup({ env: off });
    const deep = (await (await handle(new Request('https://xpense.example/health?deep=1'), env)).json()) as {
      configured: { payments: boolean };
      keys: { revenuecat: string };
    };
    expect(deep.configured.payments).toBe(false);
    expect(deep.keys.revenuecat).toBe('off');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('AI off', () => {
  const off = { AI: 'off', ANTHROPIC_API_KEY: '' };

  it('answers the AI routes with ai_off and never calls the AI', async () => {
    const { handle, env, ai } = setup({ env: off });
    for (const [path, body] of [['/v1/scan', scanBody], ['/v1/check', checkBody], ['/v1/review', reviewBody]] as const) {
      const res = await handle(post(path, body), env);
      expect(res.status).toBe(404);
      expect(((await read(res)) as { error: { code: string } }).error.code).toBe('ai_off');
    }
    expect(ai.monthlyReview).not.toHaveBeenCalled();
  });

  it('reports AI off on /health and skips the Anthropic key check', async () => {
    const { handle, env, ai } = setup({ env: off });
    const deep = (await (await handle(new Request('https://xpense.example/health?deep=1'), env)).json()) as {
      configured: { ai: boolean };
      keys: { anthropic: string };
    };
    expect(deep.configured.ai).toBe(false);
    expect(deep.keys.anthropic).toBe('off');
    expect(ai.checkKey).not.toHaveBeenCalled();
  });
});

describe('health', () => {
  const health = (deep: boolean) => new Request(`https://xpense.example/health${deep ? '?deep=1' : ''}`);

  it('asks Anthropic and RevenueCat about the keys only on ?deep=1', async () => {
    const { handle, env, ai, fetchImpl } = setup();
    expect(await (await handle(health(false), env)).json()).not.toHaveProperty('keys');
    expect(ai.checkKey).not.toHaveBeenCalled();
    const deep = (await (await handle(health(true), env)).json()) as { keys: unknown };
    expect(deep.keys).toEqual({ anthropic: 'ok', revenuecat: 'ok', supabase: 'missing' });
    expect(fetchImpl).toHaveBeenCalledWith('https://api.revenuecat.com/v1/subscribers/xpense-key-check', expect.anything());
  });

  it('reports rejected and missing keys', async () => {
    const rejected = setup({ rcStatus: 401, ai: { checkKey: vi.fn(async () => 'invalid' as const) } });
    expect(((await (await rejected.handle(health(true), rejected.env)).json()) as { keys: unknown }).keys).toEqual({
      anthropic: 'invalid',
      revenuecat: 'invalid',
      supabase: 'missing',
    });
    const missing = setup({ env: { ANTHROPIC_API_KEY: '', REVENUECAT_SECRET_KEY: undefined } });
    expect(((await (await missing.handle(health(true), missing.env)).json()) as { keys: unknown }).keys).toEqual({
      anthropic: 'missing',
      revenuecat: 'missing',
      supabase: 'missing',
    });
    const supa = setup({ supabaseStatus: 401, env: { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_x' } });
    expect(((await (await supa.handle(health(true), supa.env)).json()) as { keys: { supabase: string } }).keys.supabase).toBe('invalid');
  });

  it('rate-limits the deep check', async () => {
    const { handle, env } = setup({ env: { BURST_LIMITER: { limit: async () => ({ success: false }) } } });
    expect((await handle(health(true), env)).status).toBe(429);
  });
});

describe('burst limiter', () => {
  it('returns 429 when the binding says so', async () => {
    const { handle, env } = setup({ env: { BURST_LIMITER: { limit: async () => ({ success: false }) } } });
    const res = await handle(post('/v1/scan', scanBody), env);
    expect(res.status).toBe(429);
  });
});

describe('slow answers', () => {
  it('keeps the connection alive with whitespace, then sends valid JSON', async () => {
    const slowScan = vi.fn(() => new Promise<ReceiptResult>((resolve) => setTimeout(() => resolve(receipt), 80)));
    const { handle, env } = setup({ keepaliveMs: 10, ai: { scanReceipt: slowScan } });
    const res = await handle(post('/v1/scan', scanBody), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('no-transform');
    const text = await res.text();
    expect(text.startsWith(' ')).toBe(true);
    expect(JSON.parse(text).receipt.merchant).toBe('Corner Market');
  });

  it('reports unexpected AI failures in the body', async () => {
    const { handle, env } = setup({ ai: { checkPurchase: vi.fn(async () => Promise.reject(new Error('boom'))) }, pro: true });
    const res = await handle(post('/v1/check', checkBody), env);
    expect((await read(res)).error).toMatchObject({ code: 'ai_error', status: 502 });
  });
});

describe('account deletion', () => {
  const supabaseEnv = { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_abc' };

  it('deletes the sign-in, the usage counters and the RevenueCat customer', async () => {
    const { handle, env, kv, fetchImpl } = setup({ env: supabaseEnv });
    kv.store.set(`trial:${USER}`, '2');
    kv.store.set(`usage:${USER}:2026-10:scan`, '4');
    kv.store.set('trial:someone-else', '1');
    const res = await handle(post('/v1/account/delete', {}), env);
    expect(res.status).toBe(200);
    expect(await read(res)).toEqual({ deleted: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      `https://abc.supabase.co/auth/v1/admin/users/${USER}`,
      expect.objectContaining({ method: 'DELETE', headers: expect.objectContaining({ apikey: 'sb_secret_abc' }) }),
    );
    // New-format secret keys are never sent as a Bearer token.
    const supabaseCall = (fetchImpl as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls.find(([u]) => u.includes('supabase.co'));
    expect((supabaseCall?.[1].headers as Record<string, string>).Authorization).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledWith(`https://api.revenuecat.com/v1/subscribers/${USER}`, expect.objectContaining({ method: 'DELETE' }));
    expect([...kv.store.keys()]).toEqual(['trial:someone-else']);
  });

  it('needs a signed-in account', async () => {
    const { handle, env } = setup({ env: supabaseEnv });
    expect((await handle(post('/v1/account/delete', {}, { Authorization: '' }), env)).status).toBe(401);
  });

  it('keeps everything and says so when Supabase refuses', async () => {
    const { handle, env, kv } = setup({ env: supabaseEnv, supabaseStatus: 500 });
    kv.store.set(`trial:${USER}`, '2');
    const res = await handle(post('/v1/account/delete', {}), env);
    expect(res.status).toBe(503);
    expect(kv.store.get(`trial:${USER}`)).toBe('2');
  });

  it('keeps everything and says so when Supabase cannot be reached', async () => {
    const { handle, env, kv } = setup({ env: supabaseEnv, supabaseDown: true });
    kv.store.set(`trial:${USER}`, '2');
    const res = await handle(post('/v1/account/delete', {}), env);
    expect(res.status).toBe(503);
    expect((await read(res)).error).toMatchObject({ code: 'delete_failed' });
    expect(kv.store.get(`trial:${USER}`)).toBe('2');
  });

  it('still reports success and clears the counters when RevenueCat cannot be reached', async () => {
    const { handle, env, kv } = setup({ env: supabaseEnv, rcDown: true });
    kv.store.set(`trial:${USER}`, '2');
    const res = await handle(post('/v1/account/delete', {}), env);
    expect(res.status).toBe(200);
    expect(await read(res)).toEqual({ deleted: true });
    expect(kv.store.has(`trial:${USER}`)).toBe(false);
  });

  it('still reports success and removes the RevenueCat customer when the counters cannot be cleared', async () => {
    const { handle, env, kv, fetchImpl } = setup({ env: supabaseEnv });
    kv.list = async () => Promise.reject(new Error('KV is down'));
    const res = await handle(post('/v1/account/delete', {}), env);
    expect(res.status).toBe(200);
    expect(await read(res)).toEqual({ deleted: true });
    expect(fetchImpl).toHaveBeenCalledWith(`https://api.revenuecat.com/v1/subscribers/${USER}`, expect.objectContaining({ method: 'DELETE' }));
  });
});
