import type { Collected } from './domain/meta';

/**
 * The HTML collector for `og.json`: a plain single-pass tag scanner where the
 * first `meta`/`link`/`title`/`html` wins, so `pickMeta` stays the only place
 * that ranks fields.
 *
 * It is deliberately not a DOM: we only ever read `<meta>`, `<link>`, `<title>`
 * and `<html lang>`, and the input is already capped at 512 KiB upstream.
 */

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

const ATTRIBUTE = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: '\u00a0',
	hellip: '\u2026',
	mdash: '\u2014',
	ndash: '\u2013',
	middot: '\u00b7',
	rsquo: '\u2019',
	lsquo: '\u2018',
	rdquo: '\u201d',
	ldquo: '\u201c',
};

/** Decodes the entities that appear inside `content="..."` and `<title>`. */
export function decodeEntities(value: string): string {
	if (!value.includes('&')) return value;
	return value.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (whole: string, body: string) => {
		if (body.startsWith('#')) {
			const hex = body[1] === 'x' || body[1] === 'X';
			const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
			const printable = Number.isFinite(code) && code > 0 && code <= 0x10ffff;
			return printable ? String.fromCodePoint(code) : whole;
		}
		return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
	});
}

/** Attribute map for the inside of one tag; the first occurrence wins. */
export function attributesOf(source: string): Record<string, string> {
	const attributes: Record<string, string> = {};
	for (const match of source.matchAll(ATTRIBUTE)) {
		const name = match[1]?.toLowerCase();
		if (name === undefined) continue;
		if (attributes[name] !== undefined) continue;
		const raw = match[2] ?? match[3] ?? match[4] ?? '';
		attributes[name] = decodeEntities(raw);
	}
	return attributes;
}

export function collectFromHtml(html: string): Collected {
	const fields: Record<string, string> = {};
	let title = '';
	let lang: string | null = null;
	/** Inside `<script>` / `<style>`: markup there is text, not markup. */
	let raw: string | null = null;

	const remember = (key: string, value: string): void => {
		if (key === '') return;
		if (fields[key] === undefined) fields[key] = value;
	};

	TAG.lastIndex = 0;
	for (let match = TAG.exec(html); match !== null; match = TAG.exec(html)) {
		const closing = match[1] === '/';
		const name = (match[2] ?? '').toLowerCase();

		if (raw !== null) {
			if (closing && name === raw) raw = null;
			continue;
		}
		if (closing) continue;

		if (name === 'script' || name === 'style') {
			raw = name;
			continue;
		}

		if (name === 'meta') {
			const attributes = attributesOf(match[3] ?? '');
			const key = (attributes['property'] ?? attributes['name'] ?? '').toLowerCase();
			const content = attributes['content'];
			if (content !== undefined) remember(key, content);
			continue;
		}

		if (name === 'link') {
			const attributes = attributesOf(match[3] ?? '');
			const rel = (attributes['rel'] ?? '').toLowerCase();
			const href = attributes['href'];
			if (href === undefined) continue;
			if (rel.includes('canonical')) remember('#canonical', href);
			if (rel.includes('icon')) remember('#icon', href);
			continue;
		}

		if (name === 'html') {
			if (lang === null) {
				const value = attributesOf(match[3] ?? '')['lang'];
				if (value !== undefined && value.trim() !== '') lang = value.trim();
			}
			continue;
		}

		if (name === 'title') {
			const rest = html.slice(TAG.lastIndex);
			const end = rest.search(/<\/title\s*>/i);
			if (title === '') {
				const body = end === -1 ? rest : rest.slice(0, end);
				title = decodeEntities(body).replace(/[\u0000-\u001f\u007f]/g, ' ');
			}
			if (end !== -1) TAG.lastIndex += end;
		}
	}

	return { fields, title: title.trim(), lang };
}
