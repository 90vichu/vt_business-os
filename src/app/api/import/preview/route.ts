import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { isEntity } from '@/lib/records';
import { previewImport } from '@/lib/importer';
export const maxDuration = 60;
export const POST = route(async (req) => {
  const me = await requireApi(req, 'write'), job = await req.json();
  if (!isEntity(job.entity) || !Array.isArray(job.mapping) || !Array.isArray(job.rows)) throw new AppError('That import request is incomplete.');
  return json(await previewImport(me, job));
});
