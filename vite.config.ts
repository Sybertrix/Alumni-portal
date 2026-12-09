import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function isPublicKey(key: string) {
  if (key.startsWith('sb_publishable_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role === 'anon';
  } catch {
    return false;
  }
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_SUPABASE_');
  const {VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key} = env;
  if (Boolean(url) !== Boolean(key)) throw new Error('Set both Supabase frontend variables or leave both empty for the landing preview.');
  if (key && !isPublicKey(key)) throw new Error('The frontend accepts only a Supabase publishable or legacy anon key.');
  if (url) {
    const parsed = new URL(url);
    const localHttp = parsed.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(parsed.hostname);
    if ((!localHttp && parsed.protocol !== 'https:') || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
      throw new Error('Set the Supabase project origin to HTTPS or use loopback HTTP for local testing.');
    }
  }
  return {plugins: [react(), tailwindcss()]};
});
