import { createApp } from '../src/routes';

/**
 * EdgeOne Pages' Node Functions speak Fetch natively: `context.request` is a
 * standard `Request` and a standard `Response` comes back, so the whole bridge
 * is one `app.fetch` call — there is no `req`/`res` surgery anywhere.
 *
 * Routing is the platform's file-system convention (`cloud-functions/
 * [[default]].ts` as the catch-all), so requests arrive carrying their real
 * path and need no rewriting.
 */

/** EdgeOne's EventContext, structurally — only the fields the bridge touches. */
export interface EventContext {
	request: Request;
	/** Environment variables configured in the EdgeOne console. */
	env?: Record<string, string>;
	// `params`, `clientIp`, `uuid` and `server` exist upstream; the app never needs them.
}

export async function onRequest(context: EventContext): Promise<Response> {
	// The app is rebuilt per invocation on purpose: it is stateless (the font and
	// metadata caches live module-level in `src/fonts.ts` / `src/app/meta-cache.ts`
	// and outlive it), registering its ~15 routes costs microseconds against a
	// ~35 ms PNG, and a per-request `createApp` keeps `process.env` live for the
	// tests exactly the way local dev reads it.
	const env = context.env === undefined ? undefined : { ...process.env, ...context.env };
	try {
		return await createApp({ env }).fetch(context.request);
	} catch (error) {
		console.error('fetch-bridge-failed', { message: error instanceof Error ? error.message : 'unknown' });
		return new Response(JSON.stringify({ error: 'INTERNAL', status: 500 }), {
			status: 500,
			headers: { 'content-type': 'application/json; charset=utf-8' },
		});
	}
}
