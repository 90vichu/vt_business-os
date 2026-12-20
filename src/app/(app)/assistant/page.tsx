import { Assistant } from '@/components/assistant';
import { requirePage } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { pendingActions } from '@/lib/ai/actions';
import { isUuid } from '@/lib/validate';
export const metadata = { title: 'AI assistant' };
export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const me = await requirePage(), c = (await searchParams).c, id = isUuid(c) ? c : undefined;
  const d = await asUser(me, async (tx) => ({ messages: id ? [...await tx`select id, role, content from ai_messages where conversation_id = ${id} order by created_at`] : [], recent: [...await tx`select id, title from ai_conversations order by updated_at desc limit 20`] }));
  return <Assistant key={id ?? 'new'} conversation={d.messages.length ? id : undefined} messages={d.messages as any} recent={d.recent as any} actions={(id ? await pendingActions(me, id) : []) as any} waiting={(await pendingActions(me)) as any} />;
}
