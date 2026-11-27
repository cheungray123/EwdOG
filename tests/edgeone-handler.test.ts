import { Buffer } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { onRequest, type EventContext } from '../edgeone/handler';

/**
 * Exercises the EdgeOne bridge (`edgeone/handler.ts`, re-exported by
 * `cloud-functions/[[default]].ts`) without a deployment: the platform's
 * EventContext is faked structurally, since the runtime hands the handler a
 * standard `Request`. These cases target the platform contract — the real path
 * arrives untouched (no rewriting) and env comes from `context.env` on top of
 * `process.env`.
 */

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const ENV_KEYS = ['ALLOWED_ORIGINS', 'HOTLINK_ALLOW_EMPTY', 'CARD_TTL_SECONDS', 'META_TTL_SECONDS'] as const;
const saved: Record<string, string | undefined> = {};

function contextOf(path: string, init: RequestInit & { env?: Record<string, string> } = {}): EventContext {
	const { env, ...requestInit } = init;
	return {
		request: new Request(new URL(path, 'https://cards.example.com'), requestInit),
		env,
	};
}

async function invoke(path: string, init: RequestInit & { env?: Record<string, string> } = {}): Promise<Response> {
	return await onRequest(contextOf(path, init));
}

beforeEach(() => {
	for (const key of ENV_KEYS) {
		saved[key] = process.env[key];
		delete process.env[key];
	}
});

afterEach(() => {
	for (const key of ENV_KEYS) {
		if (saved[key] === undefined) delete process.env[key];
		else process.env[key] = saved[key];
	}
});

describe('edgeone bridge', () => {
	it('renders png on the real path, no __path rewriting needed', async () => {
		const response = await invoke('/card.png?title=Bridge%20Test', { env: { ALLOWED_ORIGINS: '*' } });
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('image/png');
		const body = Buffer.from(await response.arrayBuffer());
		expect(body.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
	});

	it('keeps the svg endpoint and passes unknown paths to the app', async () => {
		const svg = await invoke('/card.svg?title=Only%20Title', { env: { ALLOWED_ORIGINS: '*' } });
		expect(svg.status).toBe(200);
		expect(await svg.text()).toContain('Only Title');

		const missing = await invoke('/nope');
		expect(missing.status).toBe(404);
		expect(await missing.json()).toEqual({ error: 'NOT_FOUND', status: 404 });
	});

	it('rejects a card without a title', async () => {
		const response = await invoke('/card.png', { env: { ALLOWED_ORIGINS: '*' } });
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'TITLE_REQUIRED', status: 400 });
	});

	it('layers context.env over process.env', async () => {
		process.env['ALLOWED_ORIGINS'] = 'example.com';
		process.env['HOTLINK_ALLOW_EMPTY'] = 'false';

		// Live process.env: an empty referer is an error.
		const strict = await invoke('/card.png?title=Strict');
		expect(strict.status).toBe(403);
		expect(await strict.json()).toEqual({ error: 'REFERER_REQUIRED', status: 403 });

		// The invocation's env wins over both values.
		const relaxed = await invoke('/card.png?title=Relaxed', {
			env: { ALLOWED_ORIGINS: '*', HOTLINK_ALLOW_EMPTY: 'true' },
		});
		expect(relaxed.status).toBe(200);
	});

	it('blocks a foreign referer configured through context.env', async () => {
		const response = await invoke('/card.png?title=Hello', {
			env: { ALLOWED_ORIGINS: 'example.com', HOTLINK_ALLOW_EMPTY: 'false' },
			headers: { referer: 'https://evil.net/' },
		});
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({ error: 'HOST_NOT_ALLOWED', status: 403 });
	});

	it('validates the og.json target without network access', async () => {
		const blocked = await invoke('/og.json?url=http://127.0.0.1/', { env: { ALLOWED_ORIGINS: '*' } });
		expect(blocked.status).toBe(403);
		expect(await blocked.json()).toEqual({ error: 'HOST_BLOCKED', status: 403 });

		const scheme = await invoke('/og.json?url=file:///etc/passwd', { env: { ALLOWED_ORIGINS: '*' } });
		expect(scheme.status).toBe(400);
		expect(await scheme.json()).toEqual({ error: 'SCHEME_UNSUPPORTED', status: 400 });
	});

	it('reports its own runtime on health and the landing page', async () => {
		const health = await invoke('/health');
		expect(health.status).toBe(200);
		expect(await health.json()).toMatchObject({ ok: true, service: 'og-cards', version: '1.0.0', runtime: 'edgeone' });

		const landing = await invoke('/');
		expect(landing.status).toBe(200);
		expect(await landing.text()).toContain('EdgeOne Cloud Functions');
	});

	it('honours HEAD with an etag and no body', async () => {
		const response = await invoke('/card.png?title=Head', { method: 'HEAD', env: { ALLOWED_ORIGINS: '*' } });
		expect(response.status).toBe(200);
		expect(response.headers.get('etag')).toMatch(/^"[0-9a-f]{16}"$/);
		expect((await response.arrayBuffer()).byteLength).toBe(0);
	});

	it('answers preflight', async () => {
		const response = await invoke('/card.png', { method: 'OPTIONS' });
		expect(response.status).toBe(204);
		expect(response.headers.get('access-control-allow-methods')).toContain('GET');
	});
});
