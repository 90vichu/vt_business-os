import { requireApi } from '@/lib/auth';
import { json, route } from '@/lib/http';
import { decide } from '@/lib/ai/actions';
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => { const me = await requireApi(req, 'write'), { approve, allowDuplicate } = await req.json(); return json(await decide(me, (await params).id, approve === true, allowDuplicate === true)); });
