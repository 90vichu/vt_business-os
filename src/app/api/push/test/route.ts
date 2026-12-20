import { requireApi } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { json, route } from '@/lib/http';
import { push } from '@/lib/notify';
export const POST = route(async (req) => { const me = await requireApi(req), r = await push(me.userId, { title: 'Reminders are working', body: 'You’ll get follow-up and meeting reminders on this device.', url: '/settings', tag: 'test' }); if (!r.devices) throw new AppError('Turn on reminders on a device first.'); if (!r.sent) throw new AppError('The push service didn’t accept the message. Turn reminders off and on again.', 502); return json(r); });
