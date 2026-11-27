import { shortHash } from './cache';

/**
 * The edge CDN, driven by `s-maxage` on the response (`routes.ts`), absorbs the
 * public traffic; this per-instance TTL map only absorbs bursts on one warm
 * instance.
 *
 * So a miss here costs one upstream fetch, never correctness: `og.json` is a
 * cache in front of a fetch, not a store of record.
 */

interface Entry {
	body: string;
	expiresAt: number;
}

const STORE = new Map<string, Entry>();
const MAX_ENTRIES = 128;

export function keyOf(value: string): string {
	return shortHash(value);
}

export function readMeta(value: string, now: number): string | null {
	const key = keyOf(value);
	const hit = STORE.get(key);
	if (hit === undefined) return null;
	if (hit.expiresAt <= now) {
		STORE.delete(key);
		return null;
	}
	// Re-insert so the map stays ordered by last use.
	STORE.delete(key);
	STORE.set(key, hit);
	return hit.body;
}

export function writeMeta(value: string, body: string, ttlSeconds: number, now: number): void {
	const key = keyOf(value);
	STORE.delete(key);
	STORE.set(key, { body, expiresAt: now + ttlSeconds * 1000 });
	while (STORE.size > MAX_ENTRIES) {
		const oldest = STORE.keys().next();
		if (oldest.done === true) break;
		STORE.delete(oldest.value);
	}
}

export function clearMetaCache(): void {
	STORE.clear();
}

export function metaCacheSize(): number {
	return STORE.size;
}
