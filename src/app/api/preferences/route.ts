import { z } from 'zod';
import { requireApi } from '@/lib/auth';
import { asUser, AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
const t = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), b = z.boolean(), n = (a: number, c: number) => z.coerce.number().int().min(a).max(c);
const Prefs = z.object({ enabled: b, morning_summary: b, morning_time: t, follow_up_reminders: b, follow_up_time: t, follow_up_lead_minutes: n(0, 1440), meeting_reminders: b, meeting_day_before: b, meeting_lead_minutes: n(5, 1440), overdue_reminders: b, overdue_every_days: z.coerce.number().refine((x) => [1, 2, 3, 7].includes(x)), deadline_reminders: b, deadline_lead_days: n(1, 30), quiet_start: t, quiet_end: t, max_per_day: n(1, 30), hide_details: b }).partial();
export const PATCH = route(async (req) => {
  const me = await requireApi(req), p = Prefs.safeParse(await req.json());
  if (!p.success || !Object.keys(p.data).length) throw new AppError('Check the reminder settings and try again.', 422);
  await asUser(me, (tx) => tx`update notification_preferences set ${tx(p.data as any)} where member_id = ${me.userId}`);
  return json({ ok: true });
});
