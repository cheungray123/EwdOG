import type { CardInput } from '../domain/card';
import { renderCard } from '../domain/svg';
import { shortHash } from './cache';

export interface CardResponseOptions {
	ifNoneMatch: string | null;
	ttlSeconds: number;
	/** A HEAD request gets identical headers and no body. */
	head?: boolean;
}

/**
 * Deterministic output + a strong ETag means the same card URL is rendered once
 * per cache period, and revalidations cost nothing.
 */
export function cardResponse(input: CardInput, options: CardResponseOptions): Response {
	const svg = renderCard(input);
	const etag = `"${shortHash(svg)}"`;
	const headers = new Headers({
		'content-type': 'image/svg+xml; charset=utf-8',
		'cache-control': `public, max-age=${options.ttlSeconds}`,
		etag,
		'access-control-allow-origin': '*',
		'x-content-type-options': 'nosniff',
	});

	if (options.ifNoneMatch === etag) return new Response(null, { status: 304, headers });
	return new Response(options.head === true ? null : svg, { status: 200, headers });
}
