import 'server-only';
import { asUser, type Ctx, type Row } from './db';
import { ENTITIES, type EntityKey } from './entities';
import { linkedName } from './records';

const SYNONYMS: Record<string, string> = {
  cco: 'chief compliance officer', mlro: 'money laundering reporting officer', 'chief technology officer': 'cto', 'chief financial officer': 'cfo', 'chief executive officer': 'ceo',
  'non banking financial company': 'nbfc', vc: 'venture capital', 'tech support': 'technical support', 'compliance officers': 'compliance officer', banks: 'bank', nbfcs: 'nbfc', vendors: 'vendor', investors: 'investor',
  'linkedin': 'linkedin message', 'lawyer': 'legal consulting', 'lost': 'lost opportunity',
};
export type Hit = { kind: EntityKey; id: string; title: string; subtitle: string; status?: string; score: number; fuzzy: boolean; email?: string; phone?: string; linkedin?: string; date?: string };
export type Group = { kind: EntityKey; label: string; hits: Hit[] };

const join = (...a: unknown[]) => a.filter(Boolean).join(', ');
function subtitle(k: EntityKey, r: Row): string {
  switch (k) {
    case 'companies': return join(r.category, r.location);
    case 'contacts': return join(r.designation ?? r.contact_category, r.organisation);
    case 'vendors': return join(r.service_category, r.location);
    case 'investors': return join(r.type, r.location);
    case 'opportunities': return join(r.company_name, r.product);
    case 'interactions': return String(r.summary).slice(0, 140);
    case 'quotations': return join(r.vendor_name, r.amount != null && `${r.currency} ${Number(r.amount).toLocaleString('en-IN')}`);
    default: return join(r.category, linkedName(r));
  }
}

export async function search(ctx: Ctx, q: string, perKind = 8): Promise<Group[]> {
  const text = q.trim().slice(0, 120);
  if (text.replace(/\s/g, '').length < 2) return [];
  return asUser(ctx, async (tx) => {
    const found = [...await tx`select * from global_search(${text}, ${perKind})`];
    const low = text.toLowerCase(), alt = SYNONYMS[low] ?? Object.entries(SYNONYMS).reduce((s, [a, b]) => s.replace(new RegExp(`\\b${a}\\b`), b), low);
    // "overdue" and similar words describe a live status that isn't stored as text
    if (low === 'overdue' || low === 'overdue follow-ups' || low === 'overdue tasks') found.push(...(await tx`select id, title, 0.9 score, false fuzzy from tasks_v where effective_status = 'Overdue' order by due_at limit ${perKind}`).map((r) => ({ ...r, kind: 'tasks' })));
    if (alt !== low) {
      const extra = await tx`select * from global_search(${alt}, ${perKind})`;
      for (const x of extra) if (!x.fuzzy && !found.some((f) => f.id === x.id)) found.push({ ...x, score: x.score * 0.95 });
    }
    const exactSomewhere = found.some((f) => !f.fuzzy);
    const groups: Group[] = [];
    for (const kind of Object.keys(ENTITIES) as EntityKey[]) {
      // once something matches exactly, near-misses are only noise unless they're very close
      let hits = found.filter((f) => f.kind === kind && (!exactSomewhere || !f.fuzzy || f.score >= 0.63));
      if (hits.some((h) => !h.fuzzy)) hits = hits.filter((h) => !h.fuzzy);
      if (!hits.length) continue;
      const rows = await tx`select * from ${tx(ENTITIES[kind].view)} where id in ${tx(hits.map((h) => h.id))}`;
      const by = new Map(rows.map((r) => [r.id, r]));
      groups.push({
        kind, label: ENTITIES[kind].nav,
        hits: hits.filter((h) => by.has(h.id)).sort((a, b) => b.score - a.score).slice(0, perKind).map((h) => {
          const r = by.get(h.id)!;
          return { kind, id: h.id, title: r.title, subtitle: subtitle(kind, r), status: r[ENTITIES[kind].status ?? ''] ?? undefined, score: Number(h.score), fuzzy: h.fuzzy, email: r.email ?? undefined, phone: r.phone ?? undefined, linkedin: r.linkedin_url ?? undefined, date: r.occurred_at ?? r.due_date ?? undefined };
        }),
      });
    }
    const top = (g: Group) => Math.max(...g.hits.map((h) => h.score));
    return groups.sort((a, b) => top(b) - top(a) || Object.keys(ENTITIES).indexOf(a.kind) - Object.keys(ENTITIES).indexOf(b.kind));
  });
}
