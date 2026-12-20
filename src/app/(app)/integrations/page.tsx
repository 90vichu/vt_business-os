import { Integrations } from '@/components/integrations';
import { requirePage } from '@/lib/auth';
import { asSystem, asUser } from '@/lib/db';
import { env } from '@/lib/env';
export const metadata = { title: 'Integrations' };
const NOTICE: Record<string, string> = { connected: 'Connected. Press Sync now to bring in recent items.', cancelled: 'Google sign-in was cancelled. Nothing was connected.', expired: 'That sign-in took too long or was opened twice. Try again.', permission: 'Google didn’t grant the permission this needs. Try again and leave the box ticked.', failed: 'Google sign-in didn’t finish. Try again.' };
export default async function Page({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const me = await requirePage(), g = (await searchParams).google;
  const google = await asSystem(async (tx) => [...await tx`select service, google_email, last_sync_at, last_result, last_error from google_connections where member_id = ${me.userId}`]);
  const tokens = await asSystem(async (tx) => [...await tx`select id, name, scope, last_used_at, coalesce(refresh_expires_at, expires_at) ends from api_tokens where member_id = ${me.userId} and coalesce(refresh_expires_at, expires_at) > now() order by created_at desc`]);
  const [s] = await asUser(me, (tx) => tx`select mcp_write_approval from app_settings`);
  return <Integrations model={env.geminiModel} googleReady={!!env.google} google={google} tokens={tokens} approval={s.mcp_write_approval} mcpUrl={`${env.siteUrl}/api/mcp`} notice={g ? NOTICE[g] : undefined} />;
}
