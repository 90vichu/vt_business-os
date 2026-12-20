import 'server-only';
import Papa from 'papaparse';
import { asUser, AppError, type Ctx, type Row, type Tx } from './db';
import { ENTITIES, type EntityKey } from './entities';
import { parseField } from './validate';
import { createIn, findDuplicates, updateIn } from './records';

const MAX_ROWS = 5000;
const p2 = (n: number) => String(n).padStart(2, '0');
const cell = (v: unknown): string => v == null ? '' : v instanceof Date ? (v.getUTCHours() || v.getUTCMinutes() ? v.toISOString().slice(0, 16) : v.toISOString().slice(0, 10)) : String(v).trim();

export async function parseFile(file: File) {
  if (file.size > 4_000_000) throw new AppError('That file is over 4 MB. Split it into smaller files and import each one.');
  const name = file.name.toLowerCase(); let grid: string[][];
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/node');
    try { grid = (await readSheet(Buffer.from(await file.arrayBuffer()))).map((r) => r.map(cell)); } catch { throw new AppError('That Excel file couldn’t be read. Open it in Excel and save it again as .xlsx, or as CSV.'); }
  } else if (/\.(csv|tsv|txt)$/.test(name)) {
    const text = new TextDecoder('utf-8').decode(await file.arrayBuffer()).replace(/^\uFEFF/, '');
    grid = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' }).data.map((r) => r.map(cell));
  } else throw new AppError('Choose a .csv or .xlsx file. Older .xls files need saving as .xlsx first.');
  grid = grid.filter((r) => r.some(Boolean));
  if (grid.length < 2) throw new AppError('That file needs a heading row and at least one row of data.');
  if (grid.length - 1 > MAX_ROWS) throw new AppError(`That file has ${grid.length - 1} rows. Import up to ${MAX_ROWS.toLocaleString('en-IN')} at a time.`);
  const width = Math.max(...grid.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => grid[0][i] || `Column ${i + 1}`);
  return { headers, rows: grid.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '')) };
}

const simple = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function guessMapping(e: EntityKey, headers: string[]): (string | null)[] {
  const used = new Set<string>(), out: (string | null)[] = headers.map(() => null);
  const fields = ENTITIES[e].fields;
  const pass = (test: (h: string, names: string[]) => boolean) => headers.forEach((h, i) => {
    if (out[i]) return;
    const f = fields.find((x) => !used.has(x.name) && test(simple(h), [simple(x.label), simple(x.name), ...(x.importAs ?? []).map(simple)]));
    if (f) { out[i] = f.name; used.add(f.name); }
  });
  pass((h, n) => n.includes(h));
  pass((h, n) => h.length > 3 && n.some((x) => x.length > 3 && (` ${h} `).includes(` ${x} `)));
  return out;
}

/** Spreadsheets in India mostly use day/month/year */
export function normaliseDate(s: string): string {
  const m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})(?!\d)(.*)$/.exec(s);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${p2(+m[2])}-${p2(+m[1])}`;
  const t = /^(\d{1,2})[ \-]([A-Za-z]{3,9})[ \-,]+(\d{4})$/.exec(s);
  if (t) { const d = new Date(`${t[1]} ${t[2]} ${t[3]} UTC`); if (!isNaN(+d)) return d.toISOString().slice(0, 10); }
  return s;
}
function categoryFrom(designation: string): string | null {
  const d = designation.toLowerCase();
  const table: [RegExp, string][] = [[/chief compliance|\bcco\b/, 'Chief Compliance Officer'], [/money laundering|\bmlro\b|principal officer/, 'Money Laundering Reporting Officer'], [/\baml\b.*analyst|analyst.*\baml\b/, 'AML Analyst'], [/compliance/, 'Compliance Officer'], [/\bcto\b|chief technology/, 'CTO'], [/\bcfo\b|chief financ/, 'CFO'], [/\bceo\b|chief executive/, 'CEO'], [/founder/, 'Founder'], [/product manager/, 'Product Manager'], [/(technology|it|engineering) manager/, 'Technology Manager'], [/incubation/, 'Incubation Manager']];
  return table.find(([r]) => r.test(d))?.[1] ?? null;
}

export type ImportJob = { entity: EntityKey; fileName?: string; mapping: (string | null)[]; rows: string[][]; createCompanies?: boolean; choices?: Record<number, 'create' | 'skip' | 'fill'> };
export type PreviewRow = { index: number; title: string; status: 'new' | 'duplicate' | 'error'; messages: string[]; duplicate?: { id: string; title: string; match: string }; newCompany?: string; values: Row };

async function prepare(tx: Tx, ctx: Ctx, job: ImportJob): Promise<PreviewRow[]> {
  const def = ENTITIES[job.entity];
  if (!def.importable) throw new AppError('That record type can’t be imported from a spreadsheet.');
  if (!Array.isArray(job.rows) || job.rows.length > MAX_ROWS) throw new AppError('Too many rows.');
  const nameField = def.title, companies = new Map((await tx`select id, app.norm(name) n from companies_v`).map((c) => [c.n as string, c.id as string]));
  const norm = new Map<string, string>();
  const names = [...new Set(job.rows.flatMap((r) => job.mapping.map((m, i) => (m === 'company_id' ? r[i] : '')).filter(Boolean)))];
  if (names.length) for (const r of await tx`select n, app.norm(trim(n)) k from unnest(${names}::text[]) n`) norm.set(r.n, r.k);
  const existing = [...await tx`select id, ${tx(nameField)} title, app.norm(${tx(nameField)}) n, ${job.entity === 'companies' ? tx`null email, null phone, null::uuid company_id` : job.entity === 'contacts' ? tx`lower(email) email, right(regexp_replace(coalesce(phone,''), '\\D', '', 'g'), 10) phone, company_id` : tx`lower(email) email, right(regexp_replace(coalesce(phone,''), '\\D', '', 'g'), 10) phone, null::uuid company_id`} from ${tx(def.view)}`] as Row[];
  const index = { email: new Map<string, Row>(), phone: new Map<string, Row>(), name: new Map<string, Row>() };
  const remember = (r: Row) => { if (r.email) index.email.set(r.email, r); if (r.phone?.length >= 8) index.phone.set(r.phone, r); index.name.set(r.n + '|' + (r.company_id ?? r.company ?? ''), r); };
  existing.forEach(remember);

  return job.rows.map((row, i): PreviewRow => {
    const values: Row = {}, messages: string[] = [], kept: string[] = []; let newCompany: string | undefined, fatal = false;
    job.mapping.forEach((field, c) => {
      const f = def.fields.find((x) => x.name === field); let raw = row[c] ?? '';
      if (!f || !raw) return;
      if (f.name === 'company_id') {
        const id = companies.get(norm.get(raw) ?? raw.trim().toLowerCase());
        if (id) values.company_id = id; else if (job.createCompanies) newCompany = raw.trim(); else { messages.push(`No company called “${raw}” yet`); kept.push(`Company: ${raw}`); }
        return;
      }
      if (f.type === 'ref' || f.type === 'member') return;
      if (f.type === 'date' || f.type === 'datetime') raw = normaliseDate(raw);
      const { value, error } = parseField(f, raw, ctx.tz);
      if (error) { if (f.required) fatal = true; messages.push(`${f.label}: ${error}`); kept.push(`${f.label}: ${raw}`); } else values[f.name] = value;
    });
    if (!values[nameField]) { fatal = true; messages.unshift(`${def.fields.find((x) => x.name === nameField)!.label} is missing`); }
    if (job.entity === 'contacts' && !values.contact_category && values.designation) { const g = categoryFrom(values.designation); if (g) values.contact_category = g; }
    if (kept.length && !fatal) { values.notes = [values.notes, 'From import: ' + kept.join('; ')].filter(Boolean).join('\n'); messages.push('The original text will be kept in Notes'); }
    const title = values[nameField] ?? `Row ${i + 2}`;
    if (fatal) return { index: i, title, status: 'error', messages, values };
    const phone = String(values.phone ?? '').replace(/\D/g, '').slice(-10), n = String(title).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const company = values.company_id ?? newCompany?.toLowerCase() ?? '';
    const hit = (values.email && index.email.get(values.email) && { r: index.email.get(values.email)!, match: 'Same email' }) || (phone.length >= 8 && index.phone.get(phone) && { r: index.phone.get(phone)!, match: 'Same phone number' }) || (index.name.get(n + '|' + (job.entity === 'contacts' ? company : '')) && { r: index.name.get(n + '|' + (job.entity === 'contacts' ? company : ''))!, match: job.entity === 'contacts' ? 'Same name and company' : 'Same name' });
    if (hit) return { index: i, title, status: 'duplicate', messages: hit.r.id ? messages : [...messages, `Repeats row ${hit.r.row + 2} of this file`], duplicate: hit.r.id ? { id: hit.r.id, title: hit.r.title, match: hit.match } : undefined, newCompany, values };
    remember({ row: i, title, n, email: values.email, phone, company: job.entity === 'contacts' ? company : '' });
    return { index: i, title, status: 'new', messages, newCompany, values };
  });
}

export const previewImport = (ctx: Ctx, job: ImportJob) => asUser(ctx, (tx) => prepare(tx, ctx, job));

/** Runs after the person confirms. Duplicates are skipped unless they chose otherwise, and "fill" only writes into empty fields. */
export async function commitImport(base: Ctx, job: ImportJob) {
  const ctx: Ctx = { ...base, source: 'import' };
  return asUser(ctx, async (tx) => {
    const rows = await prepare(tx, ctx, job), made = new Map<string, string>(), def = ENTITIES[job.entity];
    const result = { created: 0, updated: 0, skipped: 0, failed: 0, errors: [] as { row: number; title: string; reason: string }[] };
    for (const r of rows) {
      const choice = r.status === 'error' ? 'error' : job.choices?.[r.index] ?? (r.status === 'duplicate' ? 'skip' : 'create');
      if (choice === 'error') { result.failed++; result.errors.push({ row: r.index + 2, title: r.title, reason: r.messages.join('. ') }); continue; }
      if (choice === 'skip' || (choice === 'fill' && !r.duplicate)) { result.skipped++; continue; }
      const companyWasNew = !!r.newCompany && !made.has(r.newCompany.toLowerCase());
      try {
        await tx.savepoint(async (sp) => {
          const t = sp as unknown as Tx, values = { ...r.values };
          if (r.newCompany) {
            const key = r.newCompany.toLowerCase();
            if (!made.has(key)) made.set(key, (await createIn(t, ctx, 'companies', { name: r.newCompany, lead_source: `Imported from ${job.fileName ?? 'spreadsheet'}` }, { allowDuplicate: true })).id);
            values.company_id = made.get(key);
          }
          if (choice === 'fill') {
            const [now] = await t`select * from ${t(def.view)} where id = ${r.duplicate!.id}`;
            const blanks = Object.fromEntries(Object.entries(values).filter(([k, v]) => k !== 'follow_up_date' && v != null && (now[k] == null || (Array.isArray(now[k]) && !now[k].length)) && !(Array.isArray(v) && !v.length)));
            if (Object.keys(blanks).length) { await updateIn(t, ctx, job.entity, r.duplicate!.id, blanks); result.updated++; } else result.skipped++;
          } else { await createIn(t, ctx, job.entity, values, { allowDuplicate: true }); result.created++; }
        });
      } catch (e: any) {
        if (e?.code === '42501') throw e;
        if (companyWasNew) made.delete(r.newCompany!.toLowerCase()); // rolled back with the row
        result.failed++; result.errors.push({ row: r.index + 2, title: r.title, reason: e instanceof AppError ? Object.values(e.fields ?? {}).join('. ') || e.message : 'The database rejected this row' });
      }
    }
    await tx`insert into import_runs ${tx({ member_id: ctx.userId, entity: job.entity, file_name: job.fileName ?? null, created_count: result.created, updated_count: result.updated, skipped_count: result.skipped, failed_count: result.failed, errors: tx.json(result.errors) as any })}`;
    return { ...result, companiesCreated: made.size };
  });
}
export { findDuplicates };
