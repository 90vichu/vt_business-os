import { requireApi } from '@/lib/auth';
import { json, route } from '@/lib/http';
import { search } from '@/lib/search';
export const GET = route(async (req) => { const me = await requireApi(req), u = new URL(req.url); return json(await search(me, u.searchParams.get('q') ?? '', 5)); });
