import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createClient } from '@supabase/supabase-js';

import { savedSession, sessionKeyFor, signOutHere } from '../session';

const URL_ = 'https://abc.supabase.co';
const KEY = sessionKeyFor(URL_);

function memoryStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

function session(expiresIn: number) {
  const exp = Math.floor(Date.now() / 1000) + expiresIn;
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return {
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'sam', exp })}.c2ln`,
    refresh_token: 'r',
    expires_at: exp,
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: 'sam' },
  };
}

/** The real Supabase client on a phone, with a server that answers (or doesn't). */
function phone(store: ReturnType<typeof memoryStore>, answer: () => Promise<Response>) {
  return createClient(URL_, 'k'.repeat(30), {
    auth: { storage: store, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
    global: { fetch: answer as typeof fetch },
  });
}

const offline = async () => {
  throw new TypeError('Network request failed');
};

/** Runs to the end, skipping the ~25 seconds Supabase keeps retrying. */
async function settle<T>(work: Promise<T>): Promise<T> {
  await jest.advanceTimersByTimeAsync(60_000);
  return work;
}

describe('the saved session', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    // Supabase logs the failed renewals.
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('is found under the name Supabase saves it as', async () => {
    const store = memoryStore();
    store.setItem(KEY, JSON.stringify(session(3600)));
    const { data } = await settle(phone(store, offline).auth.getSession());
    expect(data.session?.user.id).toBe('sam');
  });

  it('still says who is signed in offline, when Supabase says nobody is', async () => {
    const store = memoryStore();
    store.setItem(KEY, JSON.stringify(session(-60)));
    const { data } = await settle(phone(store, offline).auth.getSession());
    expect(data.session).toBeNull();
    expect(savedSession(store, KEY)?.user.id).toBe('sam');
  });

  it('is gone once the server turns it down', async () => {
    const store = memoryStore();
    store.setItem(KEY, JSON.stringify(session(-60)));
    const refused = async () =>
      new Response(JSON.stringify({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    await settle(phone(store, refused).auth.getSession());
    expect(savedSession(store, KEY)).toBeNull();
  });

  it('is gone after signing out offline', async () => {
    const store = memoryStore();
    store.setItem(KEY, JSON.stringify(session(-60)));
    await settle(signOutHere(phone(store, offline).auth, store, KEY));
    expect(savedSession(store, KEY)).toBeNull();
  });

  it('is nobody when nothing, or nothing readable, is saved', () => {
    const store = memoryStore();
    expect(savedSession(store, KEY)).toBeNull();
    expect(savedSession(undefined, KEY)).toBeNull();
    store.setItem(KEY, '{half');
    expect(savedSession(store, KEY)).toBeNull();
    store.setItem(KEY, '{}');
    expect(savedSession(store, KEY)).toBeNull();
  });
});
