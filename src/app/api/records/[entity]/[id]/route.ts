import { requireApi } from '@/lib/auth';
import { asUser, AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { getIn, isEntity, trashRecord, updateRecord } from '@/lib/records';
type P = { params: Promise<{ entity: string; id: string }> };
const read = async (params: P['params']) => { const { entity, id } = await params; if (!isEntity(entity)) throw new AppError('Unknown record type.', 404); return { entity, id }; };
export const GET = route(async (req, { params }: P) => {
  const me = await requireApi(req), { entity, id } = await read(params), r = await asUser(me, (tx) => getIn(tx, entity, id));
  if (!r) throw new AppError('That record no longer exists.', 404);
  return json(r);
});
export const PATCH = route(async (req, { params }: P) => { const me = await requireApi(req, 'write'), { entity, id } = await read(params); return json(await updateRecord(me, entity, id, await req.json())); });
export const DELETE = route(async (req, { params }: P) => { const me = await requireApi(req, 'write'), { entity, id } = await read(params); await trashRecord(me, entity, id); return json({ ok: true }); });
