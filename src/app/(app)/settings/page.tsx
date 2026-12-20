import { SettingsView } from '@/components/settings';
import { requirePage } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { env } from '@/lib/env';
import { listTrash, members } from '@/lib/records';
export const metadata = { title: 'Settings' };
export default async function Page() {
  const me = await requirePage();
  const d = await asUser(me, async (tx) => ({ prefs: (await tx`select * from notification_preferences`)[0], devices: [...await tx`select id, device, created_at from push_subscriptions order by created_at`], audit: [...await tx`select a.id, a.at, a.action, a.table_name, a.record_label, m.full_name actor from audit_log a left join members m on m.id = a.actor_id order by a.id desc limit 100`], s: (await tx`select stale_after_days from app_settings`)[0], imports: [...await tx`select id, file_name, created_count, skipped_count, failed_count, created_at from import_runs order by created_at desc limit 5`] }));
  return <SettingsView prefs={d.prefs} devices={d.devices} vapid={env.vapid?.pub} people={await members(me)} trash={await listTrash(me)} audit={d.audit} staleDays={d.s.stale_after_days} imports={d.imports} />;
}
