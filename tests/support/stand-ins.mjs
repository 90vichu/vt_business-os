// TEST ONLY. Small local servers that behave like the hosted services the app talks to, so the app's own code runs unchanged.
import http from 'node:http'; import https from 'node:https'; import { createHmac, createECDH, randomBytes, randomUUID } from 'node:crypto'; import { createRequire } from 'node:module';
const ece = createRequire(import.meta.url)('http_ece');
const body = (req) => new Promise((ok) => { const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => ok(Buffer.concat(c))); });
const listen = (s, port) => new Promise((ok) => s.listen(port, '127.0.0.1', () => ok(s)));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** Supabase Auth and Storage */
export async function supabase(sql, port) {
  const sessions = new Map(), files = new Map(), uploads = new Set();
  const make = (u) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', session_id: randomUUID(), exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000) })}`, t = `${h}.${createHmac('sha256', 'k').update(h).digest('base64url')}`, r = randomUUID(); sessions.set(t, u.id); sessions.set(r, u.id); return { access_token: t, refresh_token: r, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: shape(u) }; };
  const shape = (u) => ({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date(u.created_at).toISOString() });
  const s = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), p = u.pathname, raw = await body(req), json = () => JSON.parse(raw.toString() || '{}');
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, send = (c, o, h = {}) => { res.writeHead(c, { 'content-type': 'application/json', ...cors, ...h }); res.end(Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
    if (req.method === 'OPTIONS') return send(200, {});
    const bearer = req.headers.authorization?.slice(7), admin = bearer === 'test-secret' || req.headers.apikey === 'test-secret';
    if (p === '/auth/v1/token') { const b = json(); if (u.searchParams.get('grant_type') === 'refresh_token') { const id = sessions.get(b.refresh_token); if (!id) return send(400, { error_code: 'refresh_token_not_found', msg: 'x' }); return send(200, make((await sql`select * from auth.users where id=${id}`)[0])); } const [x] = await sql`select * from auth.users where email=${b.email} and password=${b.password}`; return x ? send(200, make(x)) : send(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); }
    if (p === '/auth/v1/user') { const id = sessions.get(bearer); if (!id) return send(403, { error_code: 'session_not_found', msg: 'gone' }); if (req.method === 'PUT') await sql`update auth.users set password=${json().password} where id=${id}`; return send(200, shape((await sql`select * from auth.users where id=${id}`)[0])); }
    if (p === '/auth/v1/logout') { const id = sessions.get(bearer); if (u.searchParams.get('scope') === 'global') for (const [k, v] of sessions) if (v === id) sessions.delete(k); sessions.delete(bearer); res.writeHead(204, cors); return res.end(); }
    if (p === '/auth/v1/admin/users' && admin) { const b = json(); try { return send(200, shape((await sql`insert into auth.users (email,password) values (${b.email},${b.password}) returning *`)[0])); } catch { return send(422, { error_code: 'email_exists', msg: 'exists' }); } }
    let m;
    if ((m = /^\/storage\/v1\/object\/upload\/sign\/(.+)$/.exec(p))) { if (req.method === 'POST') { if (!admin) return send(403, {}); const t = randomUUID(); uploads.add(t); return send(200, { url: `/object/upload/sign/${m[1]}?token=${t}` }); } if (!uploads.delete(u.searchParams.get('token'))) return send(400, { message: 'bad token' }); files.set(m[1], { raw, type: req.headers['content-type'] }); return send(200, { Key: m[1] }); }
    if ((m = /^\/storage\/v1\/object\/info\/(.+)$/.exec(p))) { const f = files.get(m[1]); return f && admin ? send(200, { id: '1', name: m[1], size: f.raw.length, content_type: f.type }) : send(404, { message: 'no' }); }
    if ((m = /^\/storage\/v1\/object\/sign\/(.+)$/.exec(p))) { if (req.method === 'POST') { if (!admin) return send(403, {}); const t = randomUUID(); uploads.add('r' + t); return send(200, { signedURL: `/object/sign/${m[1]}?token=${t}` }); } return uploads.has('r' + u.searchParams.get('token')) ? send(200, files.get(m[1]).raw, { 'content-type': files.get(m[1]).type }) : send(400, {}); }
    if (p.startsWith('/storage/v1/object/') && req.method === 'DELETE') { json().prefixes.forEach((x) => files.delete('documents/' + x)); return send(200, []); }
    // The real service would expose REST here; the app never uses it
    send(404, { message: 'not found ' + p });
  });
  await listen(s, port); return { files, sessions, close: () => s.close() };
}

/** Speaks the Gemini API's wire format. It isn't a language model: it picks a tool by keyword and writes its answer only from what the app's tool returned. */
export async function gemini(port) {
  const log = [];
  const s = http.createServer(async (req, res) => {
    const b = JSON.parse((await body(req)).toString()), send = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    log.push({ path: req.url, key: req.headers['x-goog-api-key'], body: b });
    const say = (parts) => send(200, { candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }] }), call = (name, args) => say([{ functionCall: { id: 'c' + log.length, name, args }, thoughtSignature: 'c2ln' }]);
    const last = b.contents.at(-1), fr = last.parts[0].functionResponse, ask = [...b.contents].reverse().find((c) => c.role === 'user' && c.parts[0].text)?.parts[0].text ?? '';
    if (fr) { const prev = b.contents.at(-2).parts[0]; if (prev.thoughtSignature !== 'c2ln') return send(400, { error: { code: 400, message: 'thought signature missing' } }); }
    if (ask.startsWith('Records (JSON')) { const d = JSON.parse(ask.slice(ask.indexOf('{'), ask.indexOf('\n\nWrite'))); return say([{ text: 'Start with ' + d.lists[0].records.map((r) => `[${r.title}](${r.link})`).join(', ') + '. See also [Made Up Ltd](/companies/00000000-0000-4000-8000-000000000000).' }]); }
    const r = fr?.response?.result, rec = (r?.records ?? []).map((x) => `- [${x.title}](${x.link}) ${x.designation ?? x.engagement_status ?? x.due_date ?? ''}`).join('\n');
    if (/mark .* complete/i.test(ask)) { if (!fr) return call('query_records', { type: 'tasks', text: /mark (.*) as/i.exec(ask)[1] }); if (fr.name === 'query_records' && r.records[0]) return call('propose_update', { type: 'tasks', id: r.records[0].id, fields: { status: 'Completed' } }); return say([{ text: 'It’s ready for you to confirm.' }]); }
    if (/add a company called/i.test(ask)) return fr ? say([{ text: fr.response.error ?? 'Please confirm.' }]) : call('propose_create', { type: 'companies', fields: { name: /called ([^,.]+)/i.exec(ask)[1], category: 'NBFC' } });
    if (/bad field/i.test(ask)) return fr ? say([{ text: 'Tool said: ' + (fr.response.error ?? 'no error') }]) : call('query_records', { type: 'contacts', filters: [{ field: 'search_text; drop table companies', op: 'is', value: 'x' }] });
    if (!fr) return /compliance officers/i.test(ask) ? call('query_records', { type: 'contacts', filters: [{ field: 'contact_category', op: 'any_of', value: 'Chief Compliance Officer|Compliance Officer|Money Laundering Reporting Officer' }] }) : /overdue/i.test(ask) ? call('query_records', { type: 'tasks', filters: [{ field: 'effective_status', op: 'is', value: 'Overdue' }] }) : call('search_everything', { query: ask });
    say([{ text: `${r?.total_matching ?? 0} found.\n${rec}\n\nAlso [Invented Person](/contacts/11111111-1111-4111-8111-111111111111).` }]);
  });
  await listen(s, port); return { log, close: () => s.close() };
}

/** A push service with a subscribed device. It can only read a message by decrypting it the way a phone does. */
export async function pushService(port, tls) {
  const got = [], dh = createECDH('prime256v1'); dh.generateKeys(); const auth = randomBytes(16); let status = 201;
  const s = https.createServer(tls, async (req, res) => { const raw = await body(req); if (status === 201) got.push({ headers: req.headers, data: JSON.parse(ece.decrypt(raw, { version: 'aes128gcm', privateKey: dh, authSecret: auth.toString('base64url') }).toString()) }); res.writeHead(status); res.end(); });
  await listen(s, port); return { got, fail: (c) => { status = c; }, subscription: { endpoint: `https://localhost:${port}/device/1`, keys: { p256dh: dh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } }, close: () => s.close() };
}

/** Google sign-in, Gmail, Calendar and People */
export async function google(port, data) {
  const events = new Map(data.events.map((e) => [e.id, e])), calls = [];
  const s = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), raw = (await body(req)).toString(), send = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }, p = u.pathname; calls.push(req.method + ' ' + req.url);
    if (p === '/auth') { const t = new URL(u.searchParams.get('redirect_uri')); t.searchParams.set('state', u.searchParams.get('state')); t.searchParams.set('code', u.searchParams.get('scope')); res.writeHead(302, { location: t.href }); return res.end(); }
    if (p === '/token') { const f = new URLSearchParams(raw); return f.get('grant_type') === 'refresh_token' ? send(200, { access_token: 'at', expires_in: 3600 }) : send(200, { access_token: 'at', refresh_token: 'rt', expires_in: 3600, scope: f.get('code'), id_token: `x.${b64({ email: 'me@vrences.test' })}.x` }); }
    if (p === '/revoke') return send(200, {});
    if (req.headers.authorization !== 'Bearer at') return send(401, { error: { message: 'bad token' } });
    if (p === '/gmail/v1/users/me/messages') return send(200, { messages: data.mail.map((m) => ({ id: m.id })) });
    if (p.startsWith('/gmail/')) return send(200, data.mail.find((m) => p.endsWith('/' + m.id)));
    if (p.endsWith('/events') && req.method === 'GET') return send(200, { items: [...events.values()] });
    if (p.endsWith('/events') && req.method === 'POST') { const e = { ...JSON.parse(raw), id: 'ev' + events.size, htmlLink: 'https://calendar.google.com/x' }; events.set(e.id, e); return send(200, e); }
    if (req.method === 'PATCH') { const id = p.split('/').pop(), e = { ...events.get(id), ...JSON.parse(raw) }; events.set(id, e); return send(200, e); }
    if (p === '/v1/people/me/connections') return send(200, { connections: data.people });
    send(404, {});
  });
  await listen(s, port); return { events, calls, close: () => s.close() };
}
