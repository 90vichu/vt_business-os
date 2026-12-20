import 'server-only';
import postgres from 'postgres';
import { need } from './env';

export type Row = Record<string, any>;
export type Tx = postgres.TransactionSql;
export type Source = 'web' | 'assistant' | 'mcp' | 'import' | 'google' | 'system';
export type Ctx = { userId: string; tz: string; role: 'admin' | 'member' | 'viewer'; source: Source };

/** Always encrypted, except to a database on this computer. DATABASE_CA_CERT also verifies the server's identity. */
const tls = (url: string) => (['localhost', '127.0.0.1'].includes(new URL(url).hostname) ? false : process.env.DATABASE_CA_CERT ? { ca: process.env.DATABASE_CA_CERT, rejectUnauthorized: true } : ('require' as const));
const g = globalThis as unknown as { __sql?: postgres.Sql };
function connection() {
  // prepare:false keeps this compatible with Supabase's transaction pooler
  return (g.__sql ??= postgres(need('DATABASE_URL'), {
    ssl: tls(need('DATABASE_URL')), max: Number(process.env.DATABASE_POOL_MAX ?? 5), prepare: false, idle_timeout: 20, connect_timeout: 15, onnotice: () => {},
    types: {
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
      time: { to: 1083, from: [1083], serialize: (x: string) => x, parse: (x: string) => x.slice(0, 5) },
      ts: { to: 1184, from: [1184], serialize: (x: string | Date) => (x instanceof Date ? x.toISOString() : x), parse: (x: string) => new Date(x).toISOString() },
      numeric: { to: 1700, from: [1700, 20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
  }));
}

/** Runs queries as the signed-in person. Row Level Security applies to everything inside. */
export function asUser<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return connection().begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ctx.userId, role: 'authenticated' })}, true),
      set_config('app.tz', ${ctx.tz}, true), set_config('app.source', ${ctx.source}, true), set_config('role', 'authenticated', true)`;
    return fn(tx);
  }) as Promise<T>;
}

/** Bypasses Row Level Security. Only for the scheduler, token checks and server-only tables. */
export function asSystem<T>(fn: (tx: Tx) => Promise<T>, tz = 'Asia/Kolkata'): Promise<T> {
  return connection().begin(async (tx) => {
    await tx`select set_config('app.tz', ${tz}, true), set_config('app.source', 'system', true)`;
    return fn(tx);
  }) as Promise<T>;
}

export async function rateLimit(key: string, max: number, seconds: number) {
  const ok = await asSystem(async (tx) => (await tx`select app.hit(${key}, ${max}, ${seconds}) ok`)[0].ok as boolean);
  if (!ok) throw new AppError('Too many requests. Wait a minute and try again.', 429);
}

export class AppError extends Error {
  status: number; fields?: Record<string, string>; extra?: Row;
  constructor(message: string, status = 400, fields?: Record<string, string>, extra?: Row) { super(message); this.status = status; this.fields = fields; this.extra = extra; }
}
