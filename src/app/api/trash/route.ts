import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { isEntity, purgeRecord, restoreRecord } from '@/lib/records';
import { supabaseAdmin } from '@/lib/supabase';
export const POST = route(async (req) => {
  const { action, entity, id } = await req.json();
  if (!isEntity(entity)) throw new AppError('Unknown record type.', 404);
  if (action === 'restore') { await restoreRecord(await requireApi(req, 'write'), entity, id); return json({ ok: true }); }
  if (action !== 'purge') throw new AppError('Unknown action.');
  const path = await purgeRecord(await requireApi(req, 'admin'), entity, id);
  if (path) await supabaseAdmin().storage.from('documents').remove([path]);
  return json({ ok: true });
});
