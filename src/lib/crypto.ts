import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { need } from './env';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const token = (prefix: string) => prefix + randomBytes(32).toString('base64url');
export function same(a: string, b: string) { const x = Buffer.from(sha256(a)), y = Buffer.from(sha256(b)); return timingSafeEqual(x, y); }
function key() { const k = Buffer.from(need('TOKEN_ENCRYPTION_KEY'), 'base64'); if (k.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes, base64 encoded'); return k; }
export function seal(text: string) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv); const body = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'); }
export function open(sealed: string) { const b = Buffer.from(sealed, 'base64'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }
