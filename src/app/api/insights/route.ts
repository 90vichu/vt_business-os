import { requireApi } from '@/lib/auth';
import { rateLimit } from '@/lib/db';
import { json, route } from '@/lib/http';
import { writeInsight } from '@/lib/ai/gemini';
export const maxDuration = 60;
export const POST = route(async (req) => { const me = await requireApi(req); await rateLimit(`insight:${me.userId}`, 6, 60); return json(await writeInsight(me)); });
