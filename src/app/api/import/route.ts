import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { isEntity } from '@/lib/records';
import { guessMapping, parseFile } from '@/lib/importer';
export const POST = route(async (req) => {
  await requireApi(req, 'write');
  const form = await req.formData(), file = form.get('file'), entity = form.get('entity');
  if (!(file instanceof File) || !isEntity(entity)) throw new AppError('Choose a file to import.');
  const parsed = await parseFile(file);
  return json({ ...parsed, fileName: file.name, mapping: guessMapping(entity, parsed.headers) });
});
