import 'server-only';
const read = (k: string) => process.env[k]?.trim() || undefined;
export function need(k: string): string {
  const v = read(k);
  if (!v) throw new Error(`${k} is not set. See .env.example.`);
  return v;
}
export const env = {
  get siteUrl() { return (read('NEXT_PUBLIC_SITE_URL') ?? 'http://localhost:3000').replace(/\/$/, ''); },
  get gemini() { return read('GEMINI_API_KEY'); },
  get geminiModel() { return read('GEMINI_MODEL') ?? 'gemini-3.8-flash'; },
  get geminiBaseUrl() { return read('GEMINI_BASE_URL'); },
  get vapid() { const pub = read('NEXT_PUBLIC_VAPID_PUBLIC_KEY'), key = read('VAPID_PRIVATE_KEY'); return pub && key ? { pub, key, subject: read('VAPID_SUBJECT') ?? 'mailto:info@vrencestechnologies.com' } : undefined; },
  get google() { const id = read('GOOGLE_CLIENT_ID'), secret = read('GOOGLE_CLIENT_SECRET'); return id && secret && read('TOKEN_ENCRYPTION_KEY') ? { id, secret } : undefined; },
  get cronSecret() { return read('CRON_SECRET'); },
  get pushExtraHosts() { return (read('PUSH_EXTRA_HOSTS') ?? '').split(',').filter(Boolean); },
};
