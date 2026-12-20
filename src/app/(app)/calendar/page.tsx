import { CalendarView } from '@/components/calendar';
import { requirePage } from '@/lib/auth';
import { calendar } from '@/lib/dashboard';
import { plusDays, today } from '@/lib/format';
export const metadata = { title: 'Calendar' };
export default async function Page({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const me = await requirePage(), s = await searchParams, now = today(me.tz), month = /^20\d\d-(0[1-9]|1[0-2])$/.test(s.month ?? '') ? s.month! : now.slice(0, 7), first = `${month}-01`, start = plusDays(first, -((new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7));
  return <CalendarView month={month} today={now} start={start} events={(await calendar(me, start, plusDays(start, 41))) as any} />;
}
