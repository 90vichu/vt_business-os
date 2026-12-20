import 'server-only';
import { asUser, AppError, type Ctx, type Row } from '../db';
import { recordPath, type EntityKey } from '../entities';
import { createIn, trashIn, updateIn } from '../records';

/** Carries out a proposed change after the person presses Confirm (or rejects it) */
export async function decide(base: Ctx, id: string, approve: boolean, allowDuplicate = false) {
  return asUser({ ...base, source: 'web' }, async (tx) => {
    const [a] = await tx`select * from ai_actions where id = ${id} for update`;
    if (!a) throw new AppError('That request no longer exists.', 404);
    if (a.status !== 'pending') throw new AppError(`This was already ${a.status}.`, 409);
    if (!approve) { await tx`update ai_actions set status = 'rejected', decided_at = now() where id = ${id}`; return { status: 'rejected' as const }; }
    const ctx: Ctx = { ...base, source: a.origin };
    await tx`select set_config('app.source', ${a.origin}, true)`;
    const e = a.entity as EntityKey, input = (a.payload as Row).input as Row;
    let recordId = a.record_id as string | null;
    if (a.operation === 'create') recordId = (await createIn(tx, ctx, e, input, { allowDuplicate })).id;
    else if (a.operation === 'update') await updateIn(tx, ctx, e, recordId!, input);
    else await trashIn(tx, e, recordId!);
    const url = a.operation === 'trash' ? null : recordPath(e, recordId!);
    await tx`update ai_actions set status = 'confirmed', decided_at = now(), record_id = ${recordId}, result = ${tx.json({ url })} where id = ${id}`;
    return { status: 'confirmed' as const, url };
  });
}
export const pendingActions = (ctx: Ctx, conversationId?: string) => asUser(ctx, async (tx) => [...await tx`select id, origin, operation, entity, payload, summary, status, result, created_at, message_id from ai_actions
  where ${conversationId ? tx`conversation_id = ${conversationId}` : tx`origin = 'mcp' and status = 'pending'`} order by created_at`]);
