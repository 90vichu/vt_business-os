import { Importer } from '@/components/importer';
import { requirePage } from '@/lib/auth';
import { connection } from '@/lib/google/client';
import { ENTITIES } from '@/lib/entities';
import { isEntity } from '@/lib/records';
export const metadata = { title: 'Import' };
export default async function Page({ searchParams }: { searchParams: Promise<{ entity?: string }> }) { const me = await requirePage(), e = (await searchParams).entity; return <Importer initial={isEntity(e) && ENTITIES[e].importable ? e : 'contacts'} googleContacts={!!(await connection(me.userId, 'contacts'))} />; }
