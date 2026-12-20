import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { createRecord, isEntity } from '@/lib/records';
type P = { params: Promise<{ entity: string }> };
export const POST = route(async (req, { params }: P) => {
  const me = await requireApi(req, 'write'), { entity } = await params;
  if (!isEntity(entity)) throw new AppError('Unknown record type.', 404);
  const { allowDuplicate, ...input } = await req.json();
  return json(await createRecord(me, entity, input, { allowDuplicate: allowDuplicate === true }), 201);
});
