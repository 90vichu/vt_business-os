import { Mark } from '@/components/shell';
import { requirePage } from '@/lib/auth';
import { getClient, normaliseScope, redirectAllowed } from '@/lib/oauth';
import { Consent } from './consent';
export const metadata = { title: 'Connect an app' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage(), s = await searchParams, client = s.client_id ? await getClient(s.client_id) : null;
  const problem = !client ? 'This app hasn’t registered with VRENCES Business OS.' : !s.redirect_uri || !redirectAllowed(client.redirect_uris, s.redirect_uri) ? 'This app asked to return to an address it didn’t register.' : s.response_type !== 'code' || s.code_challenge_method !== 'S256' || !s.code_challenge ? 'This app didn’t use the secure sign-in this server requires.' : null;
  return <main className="grid min-h-dvh place-items-center p-5"><div className="panel w-full max-w-md p-6"><Mark size={40} />{problem ? <><h1 className="mt-5 text-xl font-semibold">This app can’t connect</h1><p className="mt-1 text-soft">{problem}</p></> : <Consent app={client!.client_name} host={new URL(s.redirect_uri!).host} email={me.email} canWrite={me.role !== 'viewer' && normaliseScope(s.scope).includes('write')} q={{ client_id: s.client_id!, redirect_uri: s.redirect_uri!, state: s.state, scope: s.scope, code_challenge: s.code_challenge! }} />}</div></main>;
}
