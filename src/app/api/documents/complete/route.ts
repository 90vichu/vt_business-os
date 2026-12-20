import { requireApi } from '@/lib/auth';
import { asUser, AppError } from '@/lib/db';
import { MAX_FILE, typeOf } from '@/lib/files';
import { json, route } from '@/lib/http';
import { getIn } from '@/lib/records';
import { supabaseAdmin } from '@/lib/supabase';
import { validate } from '@/lib/validate';
/** Step 2: checks the file really arrived, then records it */
export const POST = route(async (req) => {
  const me = await requireApi(req, 'write'), { path, fileName, ...input } = await req.json();
  if (typeof path !== 'string' || !path.startsWith(me.userId + '/') || path.includes('..')) throw new AppError('That upload doesn’t belong to you.', 403);
  const { values, errors } = validate('documents', input, me.tz);
  if (Object.keys(errors).length) throw new AppError('Check the highlighted fields.', 422, errors);
  const bucket = supabaseAdmin().storage.from('documents'), { data: info, error } = await bucket.info(path);
  if (error || !info) throw new AppError('The file didn’t finish uploading. Try again.');
  const size = Number(info.size ?? 0);
  if (!size || size > MAX_FILE) { await bucket.remove([path]); throw new AppError('Files can be up to 25 MB.'); }
  const row = await asUser(me, async (tx) => { const [r] = await tx`insert into documents ${tx({ ...values, storage_path: path, file_name: String(fileName).slice(0, 200), mime_type: typeOf(String(fileName)) ?? 'application/octet-stream', size_bytes: size } as any)} returning id`; return getIn(tx, 'documents', r.id); });
  return json(row, 201);
});
