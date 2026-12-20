import { requireApi } from '@/lib/auth';
import { asUser, AppError } from '@/lib/db';
import { route } from '@/lib/http';
import { supabaseAdmin } from '@/lib/supabase';
import { isUuid } from '@/lib/validate';
/** Checks access, then sends the person to a link that stops working after a minute */
export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const me = await requireApi(req), { id } = await params, download = new URL(req.url).searchParams.has('download');
  const [d] = isUuid(id) ? await asUser(me, (tx) => tx`select storage_path, file_name from documents where id = ${id} and deleted_at is null`) : [];
  if (!d) throw new AppError('That document no longer exists.', 404);
  const { data, error } = await supabaseAdmin().storage.from('documents').createSignedUrl(d.storage_path, 60, download ? { download: d.file_name } : undefined);
  if (error) throw new AppError('That file couldn’t be opened.', 502);
  return new Response(null, { status: 302, headers: { Location: data.signedUrl, 'Cache-Control': 'no-store' } });
});
