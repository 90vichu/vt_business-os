import { currentUser } from '@/lib/auth';
import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { supabaseServer } from '@/lib/supabase';
export const POST = route(async (req) => {
  await requireApi(req); const { password } = await req.json();
  if (typeof password !== 'string' || password.length < 12) throw new AppError('Use at least 12 characters.', 422, { password: 'Use at least 12 characters' });
  if (!(await currentUser())) throw new AppError('Sign in to continue.', 401);
  const { error } = await (await supabaseServer()).auth.updateUser({ password });
  if (error) throw new AppError(error.message);
  return json({ ok: true });
});
