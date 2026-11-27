import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/routes';
import { clearMetaCache } from '../src/app/meta-cache';

const app = createApp();

const ENV_KEYS = ['ALLOWED_ORIGINS', 'HOTLINK_ALLOW_EMPTY', 'CARD_TTL_SECONDS', 'META_TTL_SECONDS'] as const;
const saved: Record<string, string | undefined> = {};

async function call(path: string, init: RequestInit = {}): Promise<Response> {
	return await app.fetch(new Request(`https://cards.example.com${path}`, init));
}

beforeEach(() => {
	for (const key of ENV_KEYS) {
		saved[key] = process.env[key];
		delete process.env[key];
	}
	clearMetaCache();
});

afterEach(() => {
	for (const key of ENV_KEYS) {
		if (saved[key] === undefined) delete process.env[key];
		else process.env[key] = saved[key];
	}
});

describe('routes', () => {
	it('serves health', async () => {
		const response = await call('/health');
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({ ok: true, service: 'og-cards', runtime: 'edgeone' });
	});

	it('serves the landing page pointing at the png endpoint', async () => {
		const response = await call('/');
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('text/html');
		const html = await response.text();
		expect(html).toContain('/card.png');
		expect(html).toContain('EdgeOne Cloud Functions');
	});

	it('rejects a card without a title', async () => {
		const response = await call('/card.png');
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'TITLE_REQUIRED', status: 400 });
	});

	it('renders png with an etag, then answers 304', async () => {
		process.env['ALLOWED_ORIGINS'] = '*';
		const first = await call('/card.png?title=Hello&theme=ink');
		expect(first.status).toBe(200);
		expect(first.headers.get('content-type')).toBe('image/png');
		expect(first.headers.get('cache-control')).toContain('s-maxage=86400');
		const etag = first.headers.get('etag');
		expect(etag).toMatch(/^"[0-9a-f]{16}"$/);
		expect((await first.arrayBuffer()).byteLength).toBeGreaterThan(4_000);

		const second = await call('/card.png?title=Hello&theme=ink', { headers: { 'if-none-match': etag ?? '' } });
		expect(second.status).toBe(304);
		expect(second.headers.get('etag')).toBe(etag);
	});

	it('answers HEAD for png with headers and no body', async () => {
		process.env['ALLOWED_ORIGINS'] = '*';
		const response = await call('/card.png?title=Hello', { method: 'HEAD' });
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('image/png');
		expect((await response.arrayBuffer()).byteLength).toBe(0);
	});

	it('keeps the svg endpoint', async () => {
		process.env['ALLOWED_ORIGINS'] = '*';
		const response = await call('/card.svg?title=Hello');
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('image/svg+xml');
		expect(await response.text()).toContain('<svg');
	});

	it('blocks a foreign referer before rendering', async () => {
		process.env['ALLOWED_ORIGINS'] = 'example.com';
		process.env['HOTLINK_ALLOW_EMPTY'] = 'false';
		const response = await call('/card.png?title=Hello', { headers: { referer: 'https://evil.net/' } });
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({ error: 'HOST_NOT_ALLOWED', status: 403 });
	});

	it('validates the og.json target without network access', async () => {
		process.env['ALLOWED_ORIGINS'] = '*';
		const blocked = await call('/og.json?url=http://127.0.0.1/');
		expect(blocked.status).toBe(403);
		expect(await blocked.json()).toEqual({ error: 'HOST_BLOCKED', status: 403 });

		const scheme = await call('/og.json?url=file:///etc/passwd');
		expect(scheme.status).toBe(400);
		expect(await scheme.json()).toEqual({ error: 'SCHEME_UNSUPPORTED', status: 400 });
	});

	it('answers preflight and unknown paths', async () => {
		const preflight = await call('/card.png', { method: 'OPTIONS' });
		expect(preflight.status).toBe(204);
		expect(preflight.headers.get('access-control-allow-methods')).toContain('GET');

		const missing = await call('/nope');
		expect(missing.status).toBe(404);
		expect(await missing.json()).toEqual({ error: 'NOT_FOUND', status: 404 });
	});
});
