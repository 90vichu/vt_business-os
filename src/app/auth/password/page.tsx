import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { NewPassword } from './form';
export const metadata = { title: 'New password' };
export default async function Page() { if (!(await currentUser())) redirect('/login?link=expired'); return <main className="grid min-h-dvh place-items-center p-5"><div className="w-full max-w-sm"><h1 className="text-[26px] font-semibold">Choose a new password</h1><NewPassword /></div></main>; }
