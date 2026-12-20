import { json, route } from '@/lib/http';
import { AppError } from '@/lib/db';
import { env } from '@/lib/env';
import { same } from '@/lib/crypto';
import { runReminders } from '@/lib/notify';
import { syncDue } from '@/lib/google/sync';
export const maxDuration = 60;
/** The scheduler calls this every five minutes with the CRON_SECRET */
const run = route(async (req) => {
  const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  if (!env.cronSecret || !same(given, env.cronSecret)) throw new AppError('Not allowed.', 401);
  const reminders = await runReminders(), google = await syncDue().catch((e) => { console.error('google sync', e); return null; });
  return json({ reminders, google });
});
export const GET = run; export const POST = run;
