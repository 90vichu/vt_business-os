import Papa from 'papaparse';
import { requireApi } from '@/lib/auth';
import { asUser, AppError, type Row } from '@/lib/db';
import { ENTITIES, ENTITY_KEYS, REF_NAME, type EntityKey } from '@/lib/entities';
import { route } from '@/lib/http';
import { isEntity } from '@/lib/records';
export const maxDuration = 60;

// Stops a cell such as =HYPERLINK(...) from running as a formula when the file is opened
const safe = (v: unknown) => { const s = v == null ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v); return /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().-]+$/.test(s) ? "'" + s : s; };
function tidy(e: EntityKey, r: Row) {
  const out: Record<string, string> = { ID: r.id };
  for (const f of ENTITIES[e].fields) if (!f.virtual) out[f.label] = safe(REF_NAME[f.name] && REF_NAME[f.name] in r ? r[REF_NAME[f.name]] : r[f.name]);
  if ('next_follow_up' in r) out['Next follow-up'] = safe(r.next_follow_up);
  if ('completed_at' in r) out['Completed on'] = safe(r.completed_at);
  if (!out['Last contacted'] && 'last_contacted_at' in r) out['Last contacted'] = safe(r.last_contacted_at);
  out['Date added'] = safe(r.created_at);
  return out;
}
const file = (body: BodyInit, type: string, name: string) => new Response(body, { headers: { 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });

export const GET = route(async (req) => {
  const p = new URL(req.url).searchParams, one = p.get('entity'), format = p.get('format') ?? 'xlsx', day = new Date().toISOString().slice(0, 10);
  if (one) {
    if (!isEntity(one)) throw new AppError('Unknown record type.', 404);
    const me = await requireApi(req);
    const rows = await asUser(me, (tx) => tx`select * from ${tx(ENTITIES[one].view)} order by created_at`);
    return file('\uFEFF' + Papa.unparse(rows.map((r) => tidy(one, r))), 'text/csv; charset=utf-8', `vrences-${one}-${day}.csv`);
  }
  const me = await requireApi(req, 'admin');
  if (format === 'json') {
    const data = await asUser(me, async (tx) => { const out: Row = {}; for (const t of [...ENTITY_KEYS, 'contact_affiliations', 'members', 'audit_log']) out[t] = (await tx`select * from ${tx(t)}`).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('search_')))); return out; });
    return file(JSON.stringify({ app: 'VRENCES Business OS', exported_at: new Date().toISOString(), tables: data }, null, 1), 'application/json', `vrences-backup-${day}.json`);
  }
  const { default: write } = await import('write-excel-file/node');
  const sheets = await asUser(me, async (tx) => { const out = []; for (const e of ENTITY_KEYS) out.push({ e, rows: (await tx`select * from ${tx(ENTITIES[e].view)} order by created_at`).map((r) => tidy(e, r)) }); return out; });
  const buf = await write(sheets.map(({ e, rows }) => {
    const heads = rows[0] ? Object.keys(rows[0]) : ['No records yet'];
    return { sheet: ENTITIES[e].plural[0].toUpperCase() + ENTITIES[e].plural.slice(1, 31), stickyRowsCount: 1, columns: heads.map((h) => ({ width: h === 'ID' ? 12 : 24 })), data: [heads.map((h) => ({ value: h, fontWeight: 'bold' as const })), ...rows.map((r) => heads.map((h) => ({ value: (r as Row)[h]?.slice(0, 32000) ?? '', type: String })))] };
  })).toBuffer();
  return file(new Uint8Array(buf), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `vrences-export-${day}.xlsx`);
});
