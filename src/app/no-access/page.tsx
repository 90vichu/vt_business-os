'use client';
import { signOut } from '@/components/shell';
export default function Page() { return <main className="grid min-h-dvh place-items-center p-5"><div className="max-w-sm"><h1 className="text-[26px] font-semibold">You don’t have access yet</h1><p className="mt-2 text-soft">You’re signed in, but an administrator hasn’t added you to VRENCES Business OS, or your access was removed.</p><button className="btn btn-main mt-5" onClick={() => signOut()}>Sign in with another account</button></div></main>; }
