import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

export function db() {
  if (!supabase) throw new Error('The alumni service has not been configured.');
  return supabase;
}

export async function result<T>(request: PromiseLike<{data: T; error: {message: string} | null}>) {
  const response = await request;
  if (response.error) throw new Error(response.error.message);
  return response.data;
}

export const date = (value: string) => new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(value));
export const str = (form: FormData, field: string) => String(form.get(field) ?? '').trim();
export const linkedIn = (value: string) => /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_%.-]+\/?$/.test(value);
