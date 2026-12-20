export const fmtDate = (d?: string | null, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => d ? new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(d.slice(0, 10) + 'T00:00:00Z')) : '';
export const fmtWhen = (d: string | null | undefined, tz: string, time = true) => d ? new Intl.DateTimeFormat('en-IN', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}) }).format(new Date(d)).replace(/\b(am|pm)\b/, (x) => x.toUpperCase()) : '';
export const dayOf = (d: string | Date, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(d));
export const today = (tz: string) => dayOf(new Date(), tz);
export const plusDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export function relDay(d: string | null | undefined, tz: string) { if (!d) return ''; const n = Math.round((Date.parse(d.slice(0, 10)) - Date.parse(today(tz))) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n < 0 && n > -14 ? `${-n} days ago` : fmtDate(d); }
export function ago(d: string) { const s = (Date.now() - +new Date(d)) / 1000; return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : s < 7 * 86400 ? `${Math.floor(s / 86400)} d ago` : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d)); }
export const fmtTime = (t?: string | null) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
export const money = (n: number | null | undefined, c = 'INR') => n == null ? '' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: c, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n);
export const size = (b: number) => b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`;
/** UTC timestamp to the value a datetime-local box needs, in the person's own time zone */
export const toLocalInput = (iso: string, tz: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)).replace(' ', 'T');
const TONES: [RegExp, string][] = [
  [/^(overdue|rejected|lost opportunity|urgent|not interested|do not contact|expired)$/i, 'bad'],
  [/^(completed|client|partner|active vendor|contract signed|client onboarded|loi received|accepted|funded|strong relationship|received)$/i, 'good'],
  [/^(high|negotiation|pending|quotation requested|requested|pilot discussion|due diligence|under evaluation|under review|preparing application|unresponsive)$/i, 'warn'],
  [/^(in progress|scheduled|in discussion|partnership discussion|meeting scheduled|demo completed|response received|contacted|engaged|applied|interview scheduled|quotation received|initial outreach sent)$/i, 'info'],
];
export const tone = (s: string) => TONES.find(([r]) => r.test(s))?.[1] ?? 'plain';
export async function api<T = any>(url: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('You appear to be offline. Your change was not saved.'), { status: 0 }); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && typeof location !== 'undefined') { location.href = '/login?next=' + encodeURIComponent(location.pathname); }
  if (!r.ok) throw Object.assign(new Error(j.error ?? 'Something went wrong. Try again.'), { status: r.status, ...j });
  return j;
}
