import { readMeta, writeMeta } from './app/meta-cache';
import { renderCardPng } from './png';
import { cardResponse } from './app/card-response';
import { shortHash } from './app/cache';
import { AppError, codeOf, statusOf } from './app/errors';
import { extractPage } from './app/extract';
import { assertHotlink } from './app/guard';
import { landingHtml } from './app/landing';
import { parseCardQuery } from './domain/card';
import { safeTarget } from './domain/place';
import { settingsOf } from './env';
import type { Env, Settings } from './env';

/**
 * The application's routes: `/card.png` is the headline (Twitter/X will not
 * read SVG), `/card.svg` keeps the deterministic vector card, `/og.json` is the
 * metadata extractor. Layout is pure functions in `src/domain/`, the PNG stack
 * is `src/png.ts` + `src/fonts.ts`, and `src/app/` holds the shared helpers.
 *
 * Routing is a hand-rolled dispatch, not a framework. The table is eight
 * entries, and EdgeOne's builder misreads `import { Hono } from "hono"` +
 * `new Hono()` anywhere in the function's import graph as an Express-style
 * framework app — it then serves the function through a wrapper that requires
 * `export default` and crashes fetch-style handlers at runtime
 * ("stdin_default is not defined"). Plain dispatch dodges that heuristic and
 * drops a dependency.
 *
 * `createApp` exists so each entry (`edgeone/handler.ts`, `dev/server.ts`) can
 * pass its own environment; the app is stateless and rebuilt per invocation.
 */

export const VERSION = '1.0.0';

export const IDENTITY = {
	version: VERSION,
	runtime: 'edgeone',
	platform: 'EdgeOne Cloud Functions',
};

/** Bump when the card design or the rasteriser changes, to invalidate ETags. */
const PNG_VERSION = 'png1';

export interface AppOptions {
	/**
	 * Deployment environment layered over `process.env`. Omit it to read
	 * `process.env` live, which is what local dev does and what the tests rely
	 * on when they mutate it per case.
	 */
	env?: Record<string, string | undefined>;
}

/** Minimal app facade — the entries only ever call `fetch`. */
export interface App {
	fetch(request: Request): Promise<Response>;
}

const HTML_HEADERS: Record<string, string> = {
	'content-type': 'text/html; charset=utf-8',
	'content-security-policy':
		"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'",
	'referrer-policy': 'no-referrer',
	'x-content-type-options': 'nosniff',
};

const PREFLIGHT_HEADERS: Record<string, string> = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'GET, HEAD, OPTIONS',
	'access-control-max-age': '86400',
};

function envOf(options: AppOptions): Env {
	const source = options.env ?? process.env;
	return {
		META_TTL_SECONDS: source['META_TTL_SECONDS'],
		CARD_TTL_SECONDS: source['CARD_TTL_SECONDS'],
		UPSTREAM_TIMEOUT_MS: source['UPSTREAM_TIMEOUT_MS'],
		UPSTREAM_MAX_BYTES: source['UPSTREAM_MAX_BYTES'],
		ALLOWED_ORIGINS: source['ALLOWED_ORIGINS'],
		HOTLINK_ALLOW_EMPTY: source['HOTLINK_ALLOW_EMPTY'],
	};
}

function imageHeaders(ttlSeconds: number): Headers {
	return new Headers({
		'cache-control': `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}, stale-while-revalidate=86400`,
		'access-control-allow-origin': '*',
		'x-content-type-options': 'nosniff',
	});
}

function jsonResponse(body: string, status: number, extra: Record<string, string> = {}): Response {
	return new Response(body, { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });
}

export function createApp(options: AppOptions = {}): App {
	/** Hono's context is gone; the guard only ever needed `header` + `url`. */
	function guard(request: Request, settings: Settings): void {
		assertHotlink(
			{ header: (name) => request.headers.get(name) ?? undefined, url: request.url },
			settings,
		);
	}

	function svgCard(request: Request, url: URL, settings: Settings): Response {
		guard(request, settings);
		const parsed = parseCardQuery(url.searchParams);
		if (!parsed.ok) throw new AppError(parsed.code);
		return cardResponse(parsed.input, {
			ifNoneMatch: request.headers.get('if-none-match'),
			ttlSeconds: settings.cardTtlSeconds,
			head: request.method === 'HEAD',
		});
	}

	async function pngCard(request: Request, url: URL, settings: Settings): Promise<Response> {
		guard(request, settings);
		const parsed = parseCardQuery(url.searchParams);
		if (!parsed.ok) throw new AppError(parsed.code);

		// Rendered bytes are deterministic, but hashing the input lets a 304 skip the
		// rasteriser entirely instead of drawing a card nobody asked for.
		const etag = `"${shortHash(`${PNG_VERSION}|${JSON.stringify(parsed.input)}`)}"`;
		const headers = imageHeaders(settings.cardTtlSeconds);
		headers.set('content-type', 'image/png');
		headers.set('etag', etag);

		if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
		if (request.method === 'HEAD') return new Response(null, { status: 200, headers });

		const { png, fontSource } = await renderCardPng(parsed.input);
		headers.set('x-og-font', fontSource);
		return new Response(png, { status: 200, headers });
	}

	async function ogMetadata(request: Request, url: URL, settings: Settings): Promise<Response> {
		guard(request, settings);
		const target = safeTarget(url.searchParams.get('url') ?? null);
		if (!target.ok) throw new AppError(target.code);

		const cacheHeaders: Record<string, string> = {
			'cache-control': `public, max-age=${settings.metaTtlSeconds}, s-maxage=${settings.metaTtlSeconds}`,
			'access-control-allow-origin': '*',
			'x-content-type-options': 'nosniff',
		};

		const cacheKey = target.url.toString();
		const now = Date.now();
		const cached = readMeta(cacheKey, now);
		if (cached !== null) return jsonResponse(cached, 200, { ...cacheHeaders, 'x-cache': 'HIT' });

		const meta = await extractPage(target.url, {
			fetchImpl: (input, init) => fetch(input, init),
			timeoutMs: settings.upstreamTimeoutMs,
			maxBytes: settings.upstreamMaxBytes,
			now,
		});

		const body = JSON.stringify(meta, null, 2);
		writeMeta(cacheKey, body, settings.metaTtlSeconds, now);
		return jsonResponse(body, 200, { ...cacheHeaders, 'x-cache': 'MISS' });
	}

	function landing(url: URL): Response {
		const html = landingHtml(url.origin, {
			cardPath: '/card.png',
			platform: IDENTITY.platform,
			blurb: '默认输出 PNG，也可要 SVG；字体按卡片内容按需取子集。',
			note: '要 PNG 加 /card.png，要矢量加 /card.svg。',
		});
		return new Response(html, { headers: { ...HTML_HEADERS, 'cache-control': 'public, max-age=300' } });
	}

	function health(): Response {
		return jsonResponse(JSON.stringify({ ok: true, service: 'og-cards', version: IDENTITY.version, runtime: IDENTITY.runtime }), 200);
	}

	function notFound(): Response {
		return jsonResponse(JSON.stringify({ error: 'NOT_FOUND', status: 404 }), 404);
	}

	async function dispatch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;
		const method = request.method;
		const settings = settingsOf(envOf(options));

		if (method === 'OPTIONS') return new Response(null, { status: 204, headers: PREFLIGHT_HEADERS });

		const readable = method === 'GET' || method === 'HEAD';
		if (readable && (path === '/card.png' || path === '/og.png')) return pngCard(request, url, settings);
		if (readable && (path === '/card.svg' || path === '/card')) return svgCard(request, url, settings);
		if (method === 'GET' && path === '/og.json') return ogMetadata(request, url, settings);
		if (method === 'GET' && path === '/') return landing(url);
		if (method === 'GET' && path === '/health') return health();
		return notFound();
	}

	return {
		async fetch(request: Request): Promise<Response> {
			try {
				return await dispatch(request);
			} catch (error) {
				if (error instanceof AppError) {
					return jsonResponse(JSON.stringify({ error: error.code, status: error.status }), error.status, {
						'cache-control': 'no-store',
					});
				}
				console.error('unhandled', { code: codeOf(error), message: error instanceof Error ? error.message : 'unknown' });
				return jsonResponse(JSON.stringify({ error: 'INTERNAL', status: statusOf(error) }), 500);
			}
		},
	};
}
