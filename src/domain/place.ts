/**
 * Upstream fetch guard.
 *
 * `/og.json?url=` makes the service fetch an arbitrary address, which is exactly
 * an SSRF primitive if left open. The guard is a deny-list over the shapes that
 * point at internal infrastructure (literals, single labels, reserved suffixes)
 * plus a small port allow-list. Redirects are followed manually so every hop is
 * re-checked.
 */

const MAX_URL_LENGTH = 2048;

const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);

const BLOCKED_SUFFIXES = [
	'localhost',
	'.localhost',
	'.local',
	'.localdomain',
	'.internal',
	'.intranet',
	'.corp',
	'.home.arpa',
	'.lan',
	'.test',
	'.invalid',
	'.example',
	'.onion',
];

function ipv4IsBlocked(hostname: string): boolean {
	const parts = hostname.split('.');
	if (parts.length !== 4) return false;
	const octets = parts.map((part) => Number(part));
	if (octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return true;
	const [a = 0, b = 0] = octets;
	if (a === 0 || a === 10 || a === 127) return true;
	if (a === 169 && b === 254) return true;
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 192 && (b === 168 || b === 0)) return true;
	if (a === 100 && b >= 64 && b <= 127) return true;
	if (a === 198 && (b === 18 || b === 19)) return true;
	if (a >= 224) return true;
	return false;
}

function ipv6IsBlocked(hostname: string): boolean {
	const address = hostname.replace(/^\[/, '').replace(/\]$/, '').toLowerCase();
	if (address === '::' || address === '::1') return true;
	if (address.startsWith('fc') || address.startsWith('fd')) return true;
	if (address.startsWith('fe80') || address.startsWith('fe8') || address.startsWith('fe9')) return true;
	const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(address);
	if (mapped?.[1]) return ipv4IsBlocked(mapped[1]);
	return false;
}

export function isBlockedHost(rawHostname: string): boolean {
	const hostname = rawHostname.trim().toLowerCase().replace(/\.$/, '');
	if (hostname === '') return true;
	if (hostname.startsWith('[') || hostname.includes(':')) return ipv6IsBlocked(hostname);
	// All-digits: decimal-encoded IPv4 (http://2130706433/), a classic bypass.
	if (/^\d+$/.test(hostname)) return true;
	if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return ipv4IsBlocked(hostname);
	for (const suffix of BLOCKED_SUFFIXES) {
		if (hostname === suffix.replace(/^\./, '') || hostname.endsWith(suffix)) return true;
	}
	// A single label never reaches a public site and often resolves internally.
	if (!hostname.includes('.')) return true;
	return false;
}

export type TargetRejection =
	| 'URL_INVALID'
	| 'URL_TOO_LONG'
	| 'SCHEME_UNSUPPORTED'
	| 'CREDENTIALS_IN_URL'
	| 'HOST_BLOCKED'
	| 'PORT_BLOCKED';

export type TargetResult = { ok: true; url: URL } | { ok: false; code: TargetRejection };

export function safeTarget(raw: string | null | undefined): TargetResult {
	if (raw === null || raw === undefined) return { ok: false, code: 'URL_INVALID' };
	const trimmed = raw.trim();
	if (trimmed === '' || trimmed.length > MAX_URL_LENGTH) {
		return { ok: false, code: trimmed.length > MAX_URL_LENGTH ? 'URL_TOO_LONG' : 'URL_INVALID' };
	}
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return { ok: false, code: 'URL_INVALID' };
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		return { ok: false, code: 'SCHEME_UNSUPPORTED' };
	}
	if (parsed.username !== '' || parsed.password !== '') return { ok: false, code: 'CREDENTIALS_IN_URL' };
	if (isBlockedHost(parsed.hostname)) return { ok: false, code: 'HOST_BLOCKED' };
	if (!ALLOWED_PORTS.has(parsed.port)) return { ok: false, code: 'PORT_BLOCKED' };
	parsed.hash = '';
	return { ok: true, url: parsed };
}

/** Resolves a `Location` header against the current hop and re-validates it. */
export function safeRedirect(from: URL, location: string): TargetResult {
	let next: URL;
	try {
		next = new URL(location, from);
	} catch {
		return { ok: false, code: 'URL_INVALID' };
	}
	return safeTarget(next.toString());
}
