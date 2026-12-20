'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
export function SearchField({ q }: { q: string }) { const [v, setV] = useState(q), r = useRouter(); useEffect(() => setV(q), [q]); return <form role="search" className="flex max-w-2xl gap-2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) r.push(`/search?q=${encodeURIComponent(v.trim())}`); }}><label className="relative flex-1"><Search size={19} className="absolute top-1/2 left-4 -translate-y-1/2 text-faint" /><input autoFocus={!q} className="field h-13 rounded-full pl-12 text-[17px]" aria-label="Search everything" placeholder="Company, person, email, phone or note" value={v} onChange={(e) => setV(e.target.value)} /></label><button className="btn btn-main h-13 px-6">Search</button></form>; }
