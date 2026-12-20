import { requireApi } from '@/lib/auth';
import { json, route } from '@/lib/http';
import { googleContacts } from '@/lib/google/sync';
export const POST = route(async (req) => json(await googleContacts(await requireApi(req, 'write'))));
