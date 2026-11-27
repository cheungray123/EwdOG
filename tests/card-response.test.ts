import { describe, expect, it } from 'vitest';
import { cardResponse } from '../src/app/card-response';
import { shortHash } from '../src/app/cache';
import type { CardInput } from '../src/domain/card';

const input: CardInput = { title: 'Hello', description: null, site: null, date: null, eyebrow: null,
	author: null,
	read: null, url: null, theme: 'paper' };

describe('shortHash', () => {
	it('is stable and 16 hex characters wide', () => {
		expect(shortHash('abc')).toMatch(/^[0-9a-f]{16}$/);
		expect(shortHash('abc')).toBe(shortHash('abc'));
		expect(shortHash('abc')).not.toBe(shortHash('abd'));
	});
});

describe('cardResponse', () => {
	it('serves the svg with a strong etag and a cache lifetime', async () => {
		const response = cardResponse(input, { ifNoneMatch: null, ttlSeconds: 600 });
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('image/svg+xml; charset=utf-8');
		expect(response.headers.get('cache-control')).toBe('public, max-age=600');
		expect(response.headers.get('access-control-allow-origin')).toBe('*');
		expect(response.headers.get('etag')).toMatch(/^"[0-9a-f]{16}"$/);
		expect(await response.text()).toContain('<svg');
	});

	it('answers 304 when the etag matches', async () => {
		const first = cardResponse(input, { ifNoneMatch: null, ttlSeconds: 600 });
		const etag = first.headers.get('etag');
		const second = cardResponse(input, { ifNoneMatch: etag, ttlSeconds: 600 });
		expect(second.status).toBe(304);
		expect(second.body).toBeNull();
		expect(second.headers.get('etag')).toBe(etag);
	});

	it('changes the etag when the payload changes', () => {
		const a = cardResponse(input, { ifNoneMatch: null, ttlSeconds: 600 });
		const b = cardResponse({ ...input, theme: 'ink' }, { ifNoneMatch: null, ttlSeconds: 600 });
		expect(a.headers.get('etag')).not.toBe(b.headers.get('etag'));
	});

	it('sends headers but no body for HEAD', () => {
		const response = cardResponse(input, { ifNoneMatch: null, ttlSeconds: 600, head: true });
		expect(response.status).toBe(200);
		expect(response.body).toBeNull();
		expect(response.headers.get('content-type')).toContain('image/svg+xml');
	});
});
