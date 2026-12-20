import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { Dossier } from '@/components/dossier';
import { requirePage } from '@/lib/auth';
import { ENTITIES } from '@/lib/entities';
import { getDossier, isEntity } from '@/lib/records';
type P = { params: Promise<{ entity: string; id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { entity } = await params; return { title: isEntity(entity) ? ENTITIES[entity].nav : undefined }; }
export default async function Page({ params }: P) {
  const me = await requirePage(), { entity, id } = await params; if (!isEntity(entity)) notFound();
  const d = await getDossier(me, entity, id); if (!d) notFound();
  return <><Link href={`/${entity}`} className="btn btn-text btn-sm mb-2 -ml-3"><ChevronLeft size={15} />{ENTITIES[entity].nav}</Link><Dossier entity={entity} data={d} tz={me.tz} /></>;
}
