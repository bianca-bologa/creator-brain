/* Supabase client for Server Components, Server Actions and Route Handlers. Uses the signed-in user's session from
   cookies with the publishable key, so Row Level Security applies to every query. No service-role key in the app. */
import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient as createPlainClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { Database } from '@/types/db';
import { supabaseEnv } from '../env';

export async function createSupabaseServerClient() {
  const { url, key } = supabaseEnv();
  const store = await cookies();
  return createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* Called from a Server Component, where cookies are read-only. The proxy refreshes the session instead. */
        }
      },
    },
  });
}

/** For API calls from a future native app: the caller sends `Authorization: Bearer <access token>`. */
export function createSupabaseTokenClient(accessToken: string) {
  const { url, key } = supabaseEnv();
  return createPlainClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type Db = Awaited<ReturnType<typeof createSupabaseServerClient>>;
