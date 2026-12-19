// Who is signed in on this device, including when there's no connection.
import type { Session } from '@supabase/supabase-js';

/** The part of localStorage these need. */
type Store = Pick<Storage, 'getItem' | 'removeItem'>;

/** Where supabase-js keeps the session: the name it picks by itself, spelled out so it can be read here too. */
export function sessionKeyFor(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
}

/**
 * The session saved on this device, whether or not it can be renewed right now; null when signed out.
 *
 * A session has to be renewed over the network about once an hour. Offline, Supabase can't, and answers "no
 * session" although the person is still signed in and the saved one works again once they're back online. It
 * only removes the saved one when they sign out or the server turns it down, so this is what tells them apart.
 */
export function savedSession(store: Store | undefined, key: string): Session | null {
  try {
    const saved = JSON.parse(store?.getItem(key) ?? 'null') as Session | null;
    return saved?.refresh_token && saved.user?.id ? saved : null;
  } catch {
    return null;
  }
}

/** Signs out on this device. Offline with a session due for renewal, Supabase gives up and leaves it saved. */
export async function signOutHere(auth: { signOut: () => Promise<unknown> }, store: Store | undefined, key: string): Promise<void> {
  try {
    await auth.signOut();
  } finally {
    if (savedSession(store, key)) store?.removeItem(key);
  }
}
