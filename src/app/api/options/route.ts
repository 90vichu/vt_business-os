import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { isEntity, members, options } from '@/lib/records';
export const GET = route(async (req) => {
  const me = await requireApi(req), p = new URL(req.url).searchParams, e = p.get('entity');
  if (e === 'members') return json((await members(me)).filter((m) => m.is_active));
  if (!isEntity(e)) throw new AppError('Unknown record type.', 404);
  return json(await options(me, e, p.get('q') ?? '', p.get('company') ?? undefined));
});
