// Prints fresh secrets to paste into .env.local and your hosting provider.
import { randomBytes } from 'node:crypto';
import * as webpush from 'web-push';
const vapid = webpush.generateVAPIDKeys();
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${vapid.publicKey}
VAPID_PRIVATE_KEY=${vapid.privateKey}
CRON_SECRET=${randomBytes(32).toString('hex')}
TOKEN_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`);
