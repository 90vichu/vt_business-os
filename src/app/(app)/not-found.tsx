import Link from 'next/link';
export default function NotFound() { return <div className="mx-auto max-w-sm py-20 text-center"><h1 className="text-xl font-semibold">That record isn’t here</h1><p className="mt-2 text-soft">It may have been moved to the trash. You can restore it from Settings.</p><Link className="btn btn-main mt-5" href="/">Go to the overview</Link></div>; }
