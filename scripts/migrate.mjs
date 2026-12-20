// Applies supabase/migrations/*.sql in order, each in its own transaction, once.
import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!url) throw new Error('Set DIRECT_DATABASE_URL (or DATABASE_URL) in .env.local');
const sql = postgres(url, { ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : 'require', max: 1, prepare: false, onnotice: () => {} });
const dir = new URL('../supabase/migrations/', import.meta.url);
try {
  await sql`create schema if not exists app`;
  await sql`create table if not exists app.migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await sql`select name from app.migrations`).map((r) => r.name));
  for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) { console.log(`already applied  ${name}`); continue; }
    const text = await readFile(new URL(name, dir), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx`insert into app.migrations (name) values (${name})`;
    });
    console.log(`applied          ${name}`);
  }
} finally { await sql.end(); }
