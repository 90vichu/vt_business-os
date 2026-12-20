import { randomUUID } from 'node:crypto';
import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { MAX_FILE, typeOf } from '@/lib/files';
import { json, route } from '@/lib/http';
import { supabaseAdmin } from '@/lib/supabase';
/** Step 1: a one-time address the browser uploads to directly, so large files never pass through the app server */
export const POST = route(async (req) => {
  const me = await requireApi(req, 'write'), { fileName, size } = await req.json(), type = typeOf(String(fileName ?? ''));
  if (!type) throw new AppError('That file type isn’t accepted. Use PDF, Word, Excel, PowerPoint, text, CSV or an image.');
  if (!(size > 0 && size <= MAX_FILE)) throw new AppError('Files can be up to 25 MB.');
  const path = `${me.userId}/${randomUUID()}.${String(fileName).split('.').pop()!.toLowerCase()}`;
  const { data, error } = await supabaseAdmin().storage.from('documents').createSignedUploadUrl(path);
  if (error) { console.error(error); throw new AppError('File storage isn’t available right now.', 502); }
  return json({ path, url: data.signedUrl, type });
});
