import { Hono } from 'hono';
import type { Context } from 'hono';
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
import type { Env } from './env';
import { settingsOf } from './env';

/**
 * The application's routes: `/card.png` is the headline (Twitter/X will not
 * read SVG), `/card.svg` keeps the deterministic vector card, `/og.json` is the
 * metadata extractor. Layout is pure functions in `src/domain/`, the PNG stack
 * is `src/png.ts` + `src/fonts.ts`, and `src/app/` holds the shared helpers —
 * no platform-specific API anywhere below.
 *
 * `createApp` exists so each entry (`edgeone/handler.ts`, `dev/server.ts`) can
 * pass its own environment; the app itself is stateless and rebuilt per
 * invocation.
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

const HTML_HEADERS: Record<string, string> = {
	'content-type': 'text/html; charset=utf-8',
	'content-security-policy':
		"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'",
	'referrer-policy': 'no-referrer',
	'x-content-type-options': 'nosniff',
};

export function createApp(options: AppOptions = {}): Hono {
	const app = new Hono();

	/** Deployment injects plain environment variables, in the console or the shell. */
	function envOf(): Env {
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

	app.get('/', (c) => {
		const origin = new URL(c.req.url).origin;
		const html = landingHtml(origin, {
			cardPath: '/card.png',
			platform: IDENTITY.platform,
			blurb: '默认输出 PNG，也可要 SVG；字体按卡片内容按需取子集。',
			note: '要 PNG 加 /card.png，要矢量加 /card.svg。',
		});
		return new Response(html, { headers: { ...HTML_HEADERS, 'cache-control': 'public, max-age=300' } });
	});

	app.get('/health', (c) => c.json({ ok: true, service: 'og-cards', version: IDENTITY.version, runtime: IDENTITY.runtime }));

	const svgHandler = (c: Context) => {
		const settings = settingsOf(envOf());
		assertHotlink(c.req, settings);
		const parsed = parseCardQuery(new URL(c.req.url).searchParams);
		if (!parsed.ok) throw new AppError(parsed.code);
		return cardResponse(parsed.input, {
			ifNoneMatch: c.req.header('if-none-match') ?? null,
			ttlSeconds: settings.cardTtlSeconds,
			head: c.req.method === 'HEAD',
		});
	};

	const pngHandler = async (c: Context) => {
		const settings = settingsOf(envOf());
		assertHotlink(c.req, settings);
		const parsed = parseCardQuery(new URL(c.req.url).searchParams);
		if (!parsed.ok) throw new AppError(parsed.code);

		// Rendered bytes are deterministic, but hashing the input lets a 304 skip the
		// rasteriser entirely instead of drawing a card nobody asked for.
		const etag = `"${shortHash(`${PNG_VERSION}|${JSON.stringify(parsed.input)}`)}"`;
		const headers = imageHeaders(settings.cardTtlSeconds);
		headers.set('content-type', 'image/png');
		headers.set('etag', etag);

		if (c.req.header('if-none-match') === etag) return new Response(null, { status: 304, headers });
		if (c.req.method === 'HEAD') return new Response(null, { status: 200, headers });

		const { png, fontSource } = await renderCardPng(parsed.input);
		headers.set('x-og-font', fontSource);
		return new Response(png, { status: 200, headers });
	};

	app.on(['GET', 'HEAD'], '/card.png', pngHandler);
	app.on(['GET', 'HEAD'], '/og.png', pngHandler);
	app.on(['GET', 'HEAD'], '/card.svg', svgHandler);
	app.on(['GET', 'HEAD'], '/card', svgHandler);

	app.get('/og.json', async (c) => {
		const settings = settingsOf(envOf());
		assertHotlink(c.req, settings);
		const target = safeTarget(c.req.query('url') ?? null);
		if (!target.ok) throw new AppError(target.code);

		const cacheKey = target.url.toString();
		const now = Date.now();
		const cached = readMeta(cacheKey, now);
		if (cached !== null) {
			const hit = new Response(cached, {
				headers: {
					'content-type': 'application/json; charset=utf-8',
					'cache-control': `public, max-age=${settings.metaTtlSeconds}, s-maxage=${settings.metaTtlSeconds}`,
					'access-control-allow-origin': '*',
					'x-content-type-options': 'nosniff',
					'x-cache': 'HIT',
				},
			});
			return hit;
		}

		const meta = await extractPage(target.url, {
			fetchImpl: (input, init) => fetch(input, init),
			timeoutMs: settings.upstreamTimeoutMs,
			maxBytes: settings.upstreamMaxBytes,
			now,
		});

		const body = JSON.stringify(meta, null, 2);
		writeMeta(cacheKey, body, settings.metaTtlSeconds, now);

		return new Response(body, {
			headers: {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': `public, max-age=${settings.metaTtlSeconds}, s-maxage=${settings.metaTtlSeconds}`,
				'access-control-allow-origin': '*',
				'x-content-type-options': 'nosniff',
				'x-cache': 'MISS',
			},
		});
	});

	app.options('*', (c) =>
		c.body(null, 204, {
			'access-control-allow-origin': '*',
			'access-control-allow-methods': 'GET, HEAD, OPTIONS',
			'access-control-max-age': '86400',
		}),
	);

	app.notFound((c) => c.json({ error: 'NOT_FOUND', status: 404 }, 404));

	app.onError((error, c) => {
		if (error instanceof AppError) {
			c.header('cache-control', 'no-store');
			return c.json({ error: error.code, status: error.status }, error.status as 400);
		}
		console.error('unhandled', { code: codeOf(error), message: error instanceof Error ? error.message : 'unknown' });
		return c.json({ error: 'INTERNAL', status: statusOf(error) }, 500);
	});

	return app;
}
