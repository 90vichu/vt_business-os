import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { isService } from '@/lib/google/client';
import { sync } from '@/lib/google/sync';
export const maxDuration = 60;
export const POST = route(async (req) => { const me = await requireApi(req, 'write'), { service } = await req.json(); if (!isService(service)) throw new AppError('Unknown Google service.'); return json({ message: await sync(me, service) }); });
