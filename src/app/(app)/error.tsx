'use client';
export default function Error({ reset }: { reset: () => void }) { return <div className="mx-auto max-w-sm py-20 text-center"><h1 className="text-xl font-semibold">This page couldn’t load</h1><p className="mt-2 text-soft">Your saved records are safe. The server may be unreachable for a moment.</p><button className="btn btn-main mt-5" onClick={reset}>Try again</button></div>; }
