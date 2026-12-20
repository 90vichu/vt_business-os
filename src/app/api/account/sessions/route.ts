import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { supabaseServer } from '@/lib/supabase';
/** Sign out here, or on every device. Works for anyone signed in, including people without access. */
export const DELETE = route(async (req) => { const o = req.headers.get('origin'), h = req.headers.get('x-forwarded-host') ?? req.headers.get('host'); if (!o || new URL(o).host !== h) throw new AppError('This request came from another site.', 403); await (await supabaseServer()).auth.signOut({ scope: new URL(req.url).searchParams.has('all') ? 'global' : 'local' }); return json({ ok: true }); });
