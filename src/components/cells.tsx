import Link from 'next/link';
import type { Column, EntityKey } from '@/lib/entities';
import { fmtWhen, money, relDay, size } from '@/lib/format';
import { Pill } from './ui';
export function Cell({ c, r, entity, tz }: { c: Column; r: Record<string, any>; entity: EntityKey; tz: string }) {
  const v = r[c.name]; if (v == null || v === '') return <span className="text-faint" aria-label="Not set">–</span>;
  switch (c.kind) {
    case 'link': return <Link href={`/${entity}/${r.id}`} className="font-medium hover:text-brand">{v}</Link>;
    case 'status': return <Pill>{String(v)}</Pill>;
    case 'date': return <span className={c.name === 'next_follow_up' || c.name === 'due_date' ? (new Date(v) < new Date(new Date().toDateString()) && !['Completed', 'Cancelled'].includes(r.effective_status) ? 'text-bad' : '') : ''}>{relDay(v, tz)}</span>;
    case 'datetime': return <>{fmtWhen(v, tz, entity === 'interactions')}</>;
    case 'money': return <span className="num">{money(v, r.currency)}</span>;
    case 'email': return <a className="link" href={`mailto:${v}`}>{v}</a>;
    case 'phone': return <a className="link num whitespace-nowrap" href={`tel:${String(v).replace(/[^\d+]/g, '')}`}>{v}</a>;
    case 'size': return <>{size(v)}</>;
    default: return <span className="line-clamp-2">{String(v)}</span>;
  }
}
