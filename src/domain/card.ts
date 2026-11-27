export type ThemeName = 'paper' | 'ink';

export interface Theme {
	/** Page colour behind the type. */
	bg: string;
	/** Top band colour: the repeating device that survives a thumbnail. */
	band: string;
	/** Type that sits on the band. */
	onBand: string;
	/** Secondary type on the band (the site name). */
	onBandMuted: string;
	text: string;
	muted: string;
	rule: string;
}

/**
 * Two palettes, strictly colourless — black, white and three greys. The top
 * band is the repeating device: at thumbnail size it is the only shape that
 * survives, and it is the same band on every card.
 */
export const THEMES: Record<ThemeName, Theme> = {
	paper: {
		bg: '#ffffff',
		band: '#141414',
		onBand: '#ffffff',
		onBandMuted: '#a3a3a3',
		text: '#141414',
		muted: '#737373',
		rule: '#e5e5e5',
	},
	ink: {
		bg: '#0a0a0a',
		band: '#fafafa',
		onBand: '#141414',
		onBandMuted: '#737373',
		text: '#fafafa',
		muted: '#8a8a8a',
		rule: '#262626',
	},
};

export interface CardInput {
	title: string;
	description: string | null;
	/** Site title, printed on the top band. */
	site: string | null;
	date: string | null;
	/** Small caps label on the band: ARTICLE, NOTE, TALK. */
	eyebrow: string | null;
	author: string | null;
	/** Reading time or any short trailing fact: "8 min read", "2026-11". */
	read: string | null;
	/** Link address, printed bottom-right without the protocol. */
	url: string | null;
	theme: ThemeName;
}

export type CardParseResult =
	| { ok: true; input: CardInput }
	| {
			ok: false;
			code:
				| 'TITLE_REQUIRED'
				| 'TITLE_TOO_LONG'
				| 'DESCRIPTION_TOO_LONG'
				| 'SITE_TOO_LONG'
				| 'DATE_TOO_LONG'
				| 'EYEBROW_TOO_LONG'
				| 'AUTHOR_TOO_LONG'
				| 'READ_TOO_LONG'
				| 'URL_TOO_LONG'
				| 'THEME_UNKNOWN';
	  };

export const LIMITS = {
	title: 160,
	description: 300,
	site: 60,
	date: 32,
	eyebrow: 24,
	author: 40,
	read: 16,
	url: 120,
} as const;

function field(params: URLSearchParams, ...names: string[]): string | null {
	for (const name of names) {
		const value = params.get(name);
		if (value === null) continue;
		const normalized = value
			.replace(/[\u0000-\u001f\u007f]/g, '')
			.replace(/\s+/g, ' ')
			.trim();
		if (normalized !== '') return normalized;
	}
	return null;
}

function isThemeName(value: string): value is ThemeName {
	return value === 'paper' || value === 'ink';
}

/**
 * Query contract (the query string is the whole API, so the same URL is always
 * the same picture and can be cached forever):
 *
 *   title* / t, description / desc, site, date, eyebrow / kind, author, read,
 *   url / link, theme=paper|ink
 */
export function parseCardQuery(params: URLSearchParams): CardParseResult {
	const title = field(params, 'title', 't');
	if (title === null) return { ok: false, code: 'TITLE_REQUIRED' };
	if (title.length > LIMITS.title) return { ok: false, code: 'TITLE_TOO_LONG' };

	const description = field(params, 'description', 'desc');
	if (description !== null && description.length > LIMITS.description) {
		return { ok: false, code: 'DESCRIPTION_TOO_LONG' };
	}

	const site = field(params, 'site');
	if (site !== null && site.length > LIMITS.site) return { ok: false, code: 'SITE_TOO_LONG' };

	const date = field(params, 'date');
	if (date !== null && date.length > LIMITS.date) return { ok: false, code: 'DATE_TOO_LONG' };

	const eyebrow = field(params, 'eyebrow', 'kind');
	if (eyebrow !== null && eyebrow.length > LIMITS.eyebrow) return { ok: false, code: 'EYEBROW_TOO_LONG' };

	const author = field(params, 'author', 'by');
	if (author !== null && author.length > LIMITS.author) return { ok: false, code: 'AUTHOR_TOO_LONG' };

	const read = field(params, 'read');
	if (read !== null && read.length > LIMITS.read) return { ok: false, code: 'READ_TOO_LONG' };

	const url = field(params, 'url', 'link');
	if (url !== null && url.length > LIMITS.url) return { ok: false, code: 'URL_TOO_LONG' };

	const rawTheme = field(params, 'theme') ?? 'paper';
	const themeName = rawTheme.toLowerCase();
	if (!isThemeName(themeName)) return { ok: false, code: 'THEME_UNKNOWN' };

	return {
		ok: true,
		input: { title, description, site, date, eyebrow, author, read, url, theme: themeName },
	};
}
