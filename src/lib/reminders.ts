// Decides which reminders are due. Pure logic with no database or clock access, so it can be tested directly.
export type Prefs = { enabled: boolean; morning_summary: boolean; morning_time: string; follow_up_reminders: boolean; follow_up_time: string; follow_up_lead_minutes: number; meeting_reminders: boolean; meeting_day_before: boolean; meeting_lead_minutes: number; overdue_reminders: boolean; overdue_every_days: number; deadline_reminders: boolean; deadline_lead_days: number; quiet_start: string; quiet_end: string; max_per_day: number; hide_details: boolean };
export type DueTask = { id: string; title: string; due_date: string; due_time: string | null; overdue: boolean; group: 'vendor' | 'investor' | 'client' };
export type Meeting = { id: string; title: string; at: string };
export type Deadline = { id: string; entity: string; title: string; date: string; what: string };
export type Planned = { key: string; kind: string; title: string; body: string; url: string };

export const localParts = (now: Date, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
};
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dayNo = (d: string) => Math.round(Date.parse(d + 'T00:00:00Z') / 864e5);
export const clock = (t: string) => { const m = mins(t), h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const inQuietHours = (m: number, p: Prefs) => { const s = mins(p.quiet_start), e = mins(p.quiet_end); return s === e ? false : s < e ? m >= s && m < e : m >= s || m < e; };

export function planReminders(input: { now: Date; tz: string; prefs: Prefs; tasks: DueTask[]; meetings: Meeting[]; deadlines: Deadline[]; sentToday: number }): Planned[] {
  const { prefs: p, tz } = input, { date: today, minutes: now } = localParts(input.now, tz);
  if (!p.enabled || inQuietHours(now, p)) return [];
  const urgent: Planned[] = [], calm: Planned[] = [];
  // A reminder window stays open for three hours, so a late scheduler run still delivers but a morning note never arrives at night
  const open = (t: string) => now >= mins(t) && now < mins(t) + 180;
  const due = input.tasks.filter((t) => !t.overdue && t.due_date === today), overdue = input.tasks.filter((t) => t.overdue);
  const meetings = input.meetings.map((m) => { const l = localParts(new Date(m.at), tz); return { ...m, ...l, left: Math.round((+new Date(m.at) - +input.now) / 60000), clock: clock(`${String(Math.floor(l.minutes / 60)).padStart(2, '0')}:${String(l.minutes % 60).padStart(2, '0')}`) }; });

  if (p.meeting_reminders) for (const m of meetings) {
    if (m.left > 0 && m.left <= p.meeting_lead_minutes) urgent.push({ key: `meeting:${m.id}:${m.at}`, kind: 'meeting', title: m.title, body: `Starts at ${m.clock}`, url: `/interactions/${m.id}` });
    else if (p.meeting_day_before && m.date === addDays(today, 1) && now >= 17 * 60) calm.push({ key: `meeting-eve:${m.id}:${m.at}`, kind: 'meeting', title: `Meeting scheduled tomorrow at ${m.clock}`, body: m.title, url: `/interactions/${m.id}` });
  }
  if (p.follow_up_reminders) {
    for (const t of due) if (t.due_time) { const left = mins(t.due_time) - now; if (left <= p.follow_up_lead_minutes && left > -30) urgent.push({ key: `task:${t.id}:${t.due_date}:${t.due_time}`, kind: 'follow-up', title: `Follow-up reminder: ${t.title}`, body: `Due today at ${clock(t.due_time)}`, url: `/tasks/${t.id}` }); }
    const allDay = due.filter((t) => !t.due_time);
    if (open(p.follow_up_time) && allDay.length) {
      if (allDay.length === 1) calm.push({ key: `task:${allDay[0].id}:${today}`, kind: 'follow-up', title: `Follow-up reminder: ${allDay[0].title}`, body: 'Due today', url: `/tasks/${allDay[0].id}` });
      else { const v = allDay.every((t) => t.group === 'vendor') ? 'vendor ' : allDay.every((t) => t.group === 'investor') ? 'investor ' : ''; calm.push({ key: `tasks:${today}`, kind: 'follow-up', title: `Reminder: You have ${plural(allDay.length, v + 'follow-up')} pending`, body: allDay.slice(0, 3).map((t) => t.title).join(', ') + (allDay.length > 3 ? ` and ${allDay.length - 3} more` : ''), url: '/tasks?due=today' }); }
    }
  }
  if (p.morning_summary && open(p.morning_time)) {
    const todays = meetings.filter((m) => m.date === today && m.left > 0), parts = [due.length && plural(due.length, 'follow-up') + ' due', todays.length && plural(todays.length, 'meeting'), overdue.length && `${overdue.length} overdue`].filter(Boolean);
    if (parts.length) calm.unshift({ key: `morning:${today}`, kind: 'summary', title: 'Your day', body: parts.join(', '), url: '/' });
  }
  if (p.overdue_reminders && overdue.length && now >= 16 * 60 && dayNo(today) % p.overdue_every_days === 0)
    calm.push({ key: `overdue:${today}`, kind: 'overdue', title: `${plural(overdue.length, 'follow-up')} overdue`, body: overdue.slice(0, 3).map((t) => t.title).join(', '), url: '/tasks?due=overdue' });
  if (p.deadline_reminders && open(p.follow_up_time)) for (const d of input.deadlines) {
    const left = dayNo(d.date) - dayNo(today);
    if (left === p.deadline_lead_days || left === 0) calm.push({ key: `deadline:${d.id}:${d.date}:${left}`, kind: 'deadline', title: `${d.what}: ${d.title}`, body: left === 0 ? 'Today' : `In ${plural(left, 'day')}`, url: `/${d.entity}/${d.id}` });
  }
  const room = Math.max(0, p.max_per_day - input.sentToday);
  return [...urgent, ...calm].slice(0, Math.max(room, 0));
}
