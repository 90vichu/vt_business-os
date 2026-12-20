// Creates the first administrator.  npm run admin:create -- you@company.com "Your Name"
import { createInterface } from 'node:readline/promises';
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';

const [email, name = ''] = process.argv.slice(2);
if (!email?.includes('@')) { console.error('Usage: npm run admin:create -- you@company.com "Your Name"'); process.exit(1); }
let password = process.env.ADMIN_PASSWORD;
if (!password) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  password = await rl.question('Choose a password (12 characters or more): ');
  rl.close();
}
if (password.length < 12) { console.error('The password needs at least 12 characters.'); process.exit(1); }

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
const sql = postgres(url, { ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : 'require', max: 1, prepare: false });
try {
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  let id = data?.user?.id;
  if (error) {
    [{ id } = {}] = await sql`select id from auth.users where lower(email) = lower(${email})`;
    if (!id) throw error;
    console.log('That sign-in already exists, so its password was left unchanged.');
  }
  await sql`insert into public.members (id, email, full_name, role) values (${id}, ${email.toLowerCase()}, ${name}, 'admin')
            on conflict (id) do update set role = 'admin', is_active = true`;
  console.log(`${email} is now an administrator.`);
} finally { await sql.end(); }
