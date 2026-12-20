import { asSystem } from '@/lib/db';
import { sha256 } from '@/lib/crypto';
import { route } from '@/lib/http';
import { cors } from '@/lib/oauth';
export const POST = route(async (req) => { const h = sha256(new URLSearchParams(await req.text()).get('token') ?? ''); await asSystem((tx) => tx`delete from api_tokens where token_hash = ${h} or refresh_hash = ${h}`); return new Response(null, { status: 200, headers: cors }); });
