'use server';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/server/supabase/server';

export async function signOut() {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    /* Not configured or already signed out: the redirect below still lands on the login page. */
  }
  redirect('/login?signed_out=1');
}
