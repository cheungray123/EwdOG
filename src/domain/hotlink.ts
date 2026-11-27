/**
 * Hotlink protection: a card may only be requested by a page on an allowed
 * domain. This stops other sites from pointing their own `og:image` at this
 * service, but it cannot stop `curl` — a `Referer` header is trivially forged.
 * For hard enforcement, put an edge WAF/rate-limit rule in front or add signed URLs.
 */

export type HotlinkCode = 'REFERER_REQUIRED' | 'REFERER_INVALID' | 'HOST_NOT_ALLOWED';

export type HotlinkVerdict = { ok: true; host: string | null } | { ok: false; code: HotlinkCode };

/** `"https://Blog.Example.com:8443/posts"`, `"example.com"`, `"*.example.com"` → host entry. */
export function normaliseEntry(raw: string): string | null {
	const trimmed = raw.trim().toLowerCase();
	if (trimmed === '') return null;
	if (trimmed === '*') return '*';

	const withoutScheme = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
	const hostPart = withoutScheme.split(/[/?#]/)[0] ?? '';
	const wildcard = hostPart.startsWith('*.');
	// Drop a trailing port, keeping IPv6 literals intact.
	const host = hostPart
		.replace(/^\*\./, '')
		.replace(/:\d+$/, '')
		.replace(/\.$/, '');
	if (host === '' || !/^[a-z0-9.-]+$/.test(host)) return null;
	return wildcard ? `*.${host}` : host;
}

/** Comma or whitespace separated allow-list; invalid entries are dropped silently. */
export function parseAllowList(raw: string | undefined | null): string[] {
	if (raw === undefined || raw === null) return [];
	const entries = raw.split(/[\s,;]+/).map(normaliseEntry);
	return [...new Set(entries.filter((entry): entry is string => entry !== null))];
}

/**
 * `example.com` matches the apex and its subdomains, `*.example.com` only the
 * subdomains, `*` matches everything (escape hatch for public deployments).
 */
export function hostAllowed(host: string, allowList: readonly string[]): boolean {
	const target = host.toLowerCase().replace(/\.$/, '');
	if (target === '') return false;
	return allowList.some((entry) => {
		if (entry === '*') return true;
		if (entry.startsWith('*.')) {
			const suffix = entry.slice(2);
			return target.endsWith(`.${suffix}`);
		}
		return target === entry || target.endsWith(`.${entry}`);
	});
}

/**
 * Host of a `Referer` / `Origin` header. Empty strings, opaque origins and
 * privacy placeholders collapse to `null`; unparsable values throw so the
 * caller can answer `REFERER_INVALID` instead of silently allowing.
 */
export function headerHost(value: string | null | undefined): string | null | 'invalid' {
	if (value === null || value === undefined) return null;
	const trimmed = value.trim();
	if (trimmed === '' || trimmed === 'about:client' || trimmed === 'null') return null;
	if (!/^https?:\/\//i.test(trimmed)) return 'invalid';
	try {
		const host = new URL(trimmed).hostname.toLowerCase().replace(/\.$/, '');
		return host === '' ? 'invalid' : host;
	} catch {
		return 'invalid';
	}
}

export interface HotlinkInput {
	referer: string | null | undefined;
	origin: string | null | undefined;
	allowList: readonly string[];
	allowEmptyReferer: boolean;
	/** The service's own hostname is always allowed so the debug page works. */
	selfHost: string | null;
}

export function checkHotlink(input: HotlinkInput): HotlinkVerdict {
	const refererHost = headerHost(input.referer);
	if (refererHost === 'invalid') return { ok: false, code: 'REFERER_INVALID' };

	const originHost = headerHost(input.origin);
	if (originHost === 'invalid') return { ok: false, code: 'REFERER_INVALID' };

	const host = refererHost ?? originHost;
	if (host === null) {
		return input.allowEmptyReferer ? { ok: true, host: null } : { ok: false, code: 'REFERER_REQUIRED' };
	}

	const selfHost = input.selfHost?.toLowerCase() ?? null;
	if (selfHost !== null && host === selfHost) return { ok: true, host };
	if (input.allowList.length === 0) return { ok: false, code: 'HOST_NOT_ALLOWED' };
	return hostAllowed(host, input.allowList) ? { ok: true, host } : { ok: false, code: 'HOST_NOT_ALLOWED' };
}
