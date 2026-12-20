import { requireApi } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { json, route } from '@/lib/http';
export const PATCH = route(async (req) => {
  const me = await requireApi(req, 'admin'), b = await req.json();
  await asUser(me, async (tx) => { if (typeof b.mcp_write_approval === 'boolean') await tx`update app_settings set mcp_write_approval = ${b.mcp_write_approval}, updated_at = now()`; if (Number.isInteger(+b.stale_after_days) && +b.stale_after_days > 0) await tx`update app_settings set stale_after_days = ${+b.stale_after_days}, updated_at = now()`; });
  return json({ ok: true });
});
