import { shortHash } from './app/cache';
import { LATIN_FALLBACK, type EmbeddedFont } from './fonts/latin';

/**
 * satori needs real font bytes; the SC card design needs real *CJK* fonts, and
 * a full Noto Sans SC is ~10 MB per weight — too much to sit in every function
 * instance and too much to commit.
 *
 * So the font is fetched per card: Google Fonts is asked for a subset that
 * contains exactly the characters on this card (`&text=`). A 60-character
 * Chinese headline comes back as an 8–30 KB TrueType file, and the subset is
 * memoised by (weight, characters), so repeated cards cost nothing.
 *
 * If that fetch fails the bundled Latin subset takes over: the card still
 * renders, but non-Latin glyphs are lost and the caller is told so through the
 * `x-og-font: fallback` response header.
 */

export const FONT_FAMILY = 'og-cards-sans';

const GOOGLE_FAMILY = 'Noto Sans SC';
/** Google serves TrueType (not woff2) to clients it does not recognise as browsers. */
const GOOGLE_UA = 'curl/8.4.0';
/**
 * Subset budget. Google silently stops subsetting — and hands back the whole
 * ~10 MB CJK font — once the request URL gets long, so the budget is measured in
 * encoded URL length, not characters. In practice a card paints ≤ ~210 distinct
 * characters because every field is truncated to its box first.
 */
const MAX_ENCODED = 3_000;
const MAX_CHARS = 480;
const CACHE_LIMIT = 24;
const CACHE = new Map<string, ArrayBuffer>();

export interface FontSet {
	fonts: EmbeddedFont[];
	source: 'remote' | 'fallback';
	/** Family name the font files declare; what the SVG asks for. */
	family: string;
	/** Stable id of the exact bytes, used as the temp-file prefix. */
	key: string;
}

export interface LoadFontsOptions {
	/** `false` skips the network entirely (tests, offline deploys). */
	remote?: boolean;
	timeoutMs?: number;
}

/** The characters actually painted on the card, deduped and capped. */
export function charactersOf(parts: readonly (string | null)[]): string {
	const seen = new Set<string>();
	let encoded = 0;
	for (const part of parts) {
		if (part === null) continue;
		for (const character of part) {
			if (character === '\n' || character === '\r' || character === '\t') continue;
			if (seen.has(character)) continue;
			encoded += encodeURIComponent(character).length;
			if (encoded > MAX_ENCODED) return finish(seen);
			seen.add(character);
			if (seen.size >= MAX_CHARS) return finish(seen);
		}
	}
	return finish(seen);
}

/** Uppercased eyebrows, the ellipsis glyph and a space are always wanted. */
function finish(seen: Set<string>): string {
	for (const character of ' \u2026') seen.add(character);
	return Array.from(seen).join('');
}

async function fetchSubset(characters: string, weight: 400 | 700, timeoutMs: number): Promise<ArrayBuffer | null> {
	const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(GOOGLE_FAMILY)}:wght@${weight}&text=${encodeURIComponent(characters)}`;
	try {
		const css = await fetch(cssUrl, {
			headers: { 'user-agent': GOOGLE_UA },
			signal: AbortSignal.timeout(timeoutMs),
		});
		if (!css.ok) return null;
		const address = (await css.text()).match(/src:\s*url\((https:[^)]+?)\)/)?.[1];
		if (address === undefined) return null;

		const font = await fetch(address, { signal: AbortSignal.timeout(timeoutMs) });
		if (!font.ok) return null;
		const data = await font.arrayBuffer();
		return data.byteLength > 0 ? data : null;
	} catch {
		return null;
	}
}

async function cachedSubset(characters: string, weight: 400 | 700, timeoutMs: number): Promise<ArrayBuffer | null> {
	const key = `${weight}|${shortHash(characters)}`;
	const hit = CACHE.get(key);
	if (hit !== undefined) {
		CACHE.delete(key);
		CACHE.set(key, hit);
		return hit;
	}

	const data = await fetchSubset(characters, weight, timeoutMs);
	if (data === null) return null;

	CACHE.set(key, data);
	while (CACHE.size > CACHE_LIMIT) {
		const oldest = CACHE.keys().next();
		if (oldest.done === true) break;
		CACHE.delete(oldest.value);
	}
	return data;
}

const FALLBACK_FAMILY = 'Noto Sans';
const REMOTE_FAMILY = 'Noto Sans SC';

export async function loadFonts(parts: readonly (string | null)[], options: LoadFontsOptions = {}): Promise<FontSet> {
	const remote = options.remote ?? true;
	const characters = charactersOf(parts);
	const key = shortHash(characters);

	if (!remote) {
		return { fonts: [...LATIN_FALLBACK], source: 'fallback', family: FALLBACK_FAMILY, key: `lat-${key}` };
	}

	const timeoutMs = options.timeoutMs ?? 4_000;
	const [regular, bold] = await Promise.all([
		cachedSubset(characters, 400, timeoutMs),
		cachedSubset(characters, 700, timeoutMs),
	]);

	if (regular === null || bold === null) {
		return { fonts: [...LATIN_FALLBACK], source: 'fallback', family: FALLBACK_FAMILY, key: `lat-${key}` };
	}

	return {
		fonts: [
			{ name: FONT_FAMILY, data: regular, weight: 400, style: 'normal' },
			{ name: FONT_FAMILY, data: bold, weight: 700, style: 'normal' },
		],
		source: 'remote',
		family: REMOTE_FAMILY,
		key: `sub-${key}`,
	};
}

export function clearFontCache(): void {
	CACHE.clear();
}

export function fontCacheSize(): number {
	return CACHE.size;
}
