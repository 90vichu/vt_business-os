import { env } from '@/lib/env';
import { cors } from '@/lib/oauth';
export const dynamic = 'force-dynamic';
export const GET = () => { const s = env.siteUrl; return Response.json({ issuer: s, authorization_endpoint: `${s}/oauth/authorize`, token_endpoint: `${s}/api/oauth/token`, registration_endpoint: `${s}/api/oauth/register`, revocation_endpoint: `${s}/api/oauth/revoke`, response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'], scopes_supported: ['read', 'write'], authorization_response_iss_parameter_supported: true }, { headers: cors }); };
export const OPTIONS = () => new Response(null, { status: 204, headers: cors });
