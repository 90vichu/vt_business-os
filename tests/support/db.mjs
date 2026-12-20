import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
export const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:5432/postgres';
export async function freshDatabase(name) {
  const root = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await root.unsafe(`drop database if exists ${name} with (force)`);
  await root.unsafe(`create database ${name}`);
  await root.end();
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${name}`);
  const sql = postgres(url, { max: 4, prepare: false, onnotice: () => {} });
  await sql.unsafe(readFileSync(new URL('./supabase-shim.sql', import.meta.url), 'utf8'));
  execFileSync('node', ['scripts/migrate.mjs'], { env: { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url }, stdio: process.env.VERBOSE ? 'inherit' : 'pipe' });
  return { url, sql };
}
