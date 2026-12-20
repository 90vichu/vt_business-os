import 'server-only';
import { AppError } from './db';

/** Wraps an API route: known problems become clear messages, unknown ones are logged and kept private. */
export function route<A extends unknown[]>(fn: (req: Request, ...a: A) => Promise<Response>) {
  return async (req: Request, ...a: A): Promise<Response> => {
    try { return await fn(req, ...a); } catch (e: any) {
      if (e instanceof AppError) return Response.json({ error: e.message, fields: e.fields, ...e.extra }, { status: e.status });
      if (e?.code === '42501') return Response.json({ error: 'Your account doesn’t have permission to do this.' }, { status: 403 });
      if (e?.code === 'P0001') return Response.json({ error: e.message }, { status: 400 });
      if (e instanceof SyntaxError) return Response.json({ error: 'The request wasn’t valid JSON.' }, { status: 400 });
      console.error(`[${req.method} ${new URL(req.url).pathname}]`, e);
      return Response.json({ error: 'Something went wrong on the server. Your change was not saved.' }, { status: 500 });
    }
  };
}
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
