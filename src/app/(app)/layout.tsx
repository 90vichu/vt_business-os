import { Shell } from '@/components/shell';
import { requirePage } from '@/lib/auth';
import { asSystem } from '@/lib/db';
import { env } from '@/lib/env';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const m = await requirePage(), [c] = await asSystem((tx) => tx`select 1 from google_connections where member_id = ${m.userId} and service = 'calendar'`);
  return <Shell me={{ id: m.userId, name: m.name, email: m.email, role: m.role, tz: m.tz, calendar: !!c, gemini: !!env.gemini }}>{children}</Shell>;
}
