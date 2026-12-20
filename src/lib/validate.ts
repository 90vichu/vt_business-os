import { ENTITIES, type EntityKey, type Field } from './entities.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID.test(s);
const realDate = (s: string) => { const d = new Date(s + 'T00:00:00Z'); return !isNaN(+d) && d.toISOString().slice(0, 10) === s; };

/** Turns "2026-12-20T15:30" in a time zone into a UTC timestamp */
export function zonedToUtc(local: string, tz: string): string {
  const guess = new Date(local.length === 10 ? local + 'T00:00:00Z' : local.slice(0, 16) + ':00Z');
  const offset = (d: Date) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - +d;
  };
  const first = new Date(+guess - offset(guess));
  return new Date(+guess - offset(first)).toISOString();
}

export function parseField(f: Field, raw: unknown, tz: string): { value?: unknown; error?: string } {
  if (f.type === 'tags') {
    const list = (Array.isArray(raw) ? raw : String(raw ?? '').split(/[,;]/)).map((t) => String(t).trim()).filter(Boolean);
    return { value: [...new Set(list)].slice(0, 30).map((t) => t.slice(0, 50)) };
  }
  const s = raw === null || raw === undefined ? '' : String(raw).trim();
  if (!s) return f.required ? { error: `${f.label} is required` } : { value: null };
  switch (f.type) {
    case 'select': {
      const hit = f.options!.find((o) => o.toLowerCase() === s.toLowerCase());
      return hit ? { value: hit } : { error: `“${s.slice(0, 40)}” isn’t one of the choices for ${f.label}` };
    }
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? { value: s.toLowerCase() } : { error: 'Enter a full email address, such as name@company.com' };
    case 'phone': { const d = s.replace(/\D/g, ''); return d.length >= 6 && d.length <= 15 && !/[a-z]{4,}/i.test(s) ? { value: s } : { error: 'Enter a phone number with 6 to 15 digits' }; }
    case 'url': {
      try {
        const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[\w.-]+:\d/.test(s) ? s : 'https://' + s);
        if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw 0;
        return { value: u.href.replace(/\/$/, '') };
      } catch { return { error: 'Enter a web address, such as example.com' }; }
    }
    case 'number': { const n = Number(s.replace(/[,₹$€£\s]/g, '')); return Number.isFinite(n) && n >= 0 && n < 1e12 ? { value: n } : { error: 'Enter a number' }; }
    case 'date': return /^\d{4}-\d\d-\d\d$/.test(s) && realDate(s) ? { value: s } : { error: 'Enter a date as YYYY-MM-DD' };
    case 'time': return /^([01]\d|2[0-3]):[0-5]\d/.test(s) ? { value: s.slice(0, 5) } : { error: 'Enter a time as HH:MM' };
    case 'datetime': {
      const local = /^(\d{4}-\d\d-\d\d)([T ]([01]\d|2[0-3]):[0-5]\d(:\d\d(\.\d+)?)?)?$/.exec(s);
      if (local && realDate(local[1])) return { value: zonedToUtc(s.replace(' ', 'T'), tz) };
      const d = new Date(s);
      return /T.*(Z|[+-]\d\d:?\d\d)$/.test(s) && !isNaN(+d) ? { value: d.toISOString() } : { error: 'Enter a date and time' };
    }
    case 'ref': case 'member': return isUuid(s) ? { value: s } : { error: `Choose a ${f.label.toLowerCase()} from the list` };
    case 'textarea': return { value: s.slice(0, 20000) };
    default: return { value: s.slice(0, 500) };
  }
}

/** Checks input against the record type. Unknown fields are ignored, so nobody can write a column the form doesn't offer. */
export function validate(entity: EntityKey, input: Record<string, unknown>, tz: string, partial = false) {
  const values: Record<string, unknown> = {}, virtual: Record<string, unknown> = {}, errors: Record<string, string> = {};
  for (const f of ENTITIES[entity].fields) {
    const present = f.name in input;
    if (!present && partial) continue;
    let raw = input[f.name];
    if ((raw === undefined || raw === '' || raw === null) && f.default !== undefined) raw = f.default;
    if (!present && raw === undefined && !f.required) continue;
    const { value, error } = parseField(f, raw, tz);
    if (error) errors[f.name] = error;
    else (f.virtual ? virtual : values)[f.name] = value;
  }
  return { values, virtual, errors };
}
