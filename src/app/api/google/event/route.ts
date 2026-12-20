import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { toCalendar } from '@/lib/google/sync';
export const POST = route(async (req) => { const me = await requireApi(req, 'write'), { entity, id } = await req.json(); if (entity !== 'tasks' && entity !== 'interactions') throw new AppError('Only tasks and meetings can go to the calendar.'); return json(await toCalendar(me, entity, id)); });
