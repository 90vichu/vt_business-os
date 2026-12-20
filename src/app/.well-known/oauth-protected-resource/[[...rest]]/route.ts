import { env } from '@/lib/env';
import { cors } from '@/lib/oauth';
export const dynamic = 'force-dynamic';
export const GET = () => Response.json({ resource: `${env.siteUrl}/api/mcp`, authorization_servers: [env.siteUrl], scopes_supported: ['read', 'write'], bearer_methods_supported: ['header'], resource_name: 'VRENCES Business OS' }, { headers: cors });
export const OPTIONS = () => new Response(null, { status: 204, headers: cors });
