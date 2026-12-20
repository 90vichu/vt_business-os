import { requireApi } from '@/lib/auth';
import { AppError, rateLimit } from '@/lib/db';
import { json, route } from '@/lib/http';
import { ask } from '@/lib/ai/gemini';
import { pendingActions } from '@/lib/ai/actions';
export const maxDuration = 60;
export const POST = route(async (req) => {
  const me = await requireApi(req), { message, conversationId } = await req.json();
  if (typeof message !== 'string' || !message.trim()) throw new AppError('Type a question first.');
  await rateLimit(`ai:${me.userId}`, 20, 60);
  const r = await ask(me, message.trim().slice(0, 4000), conversationId);
  return json({ ...r, actions: (await pendingActions(me, r.conversationId)).filter((a) => a.message_id === r.messageId) });
});
