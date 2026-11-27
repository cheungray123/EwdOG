export type ThemeName = 'paper' | 'ink';

export interface Theme {
	/** Page colour behind the type. */
	bg: string;
	/** Solid block that fills the right column. */
	panel: string;
	/** Type that sits inside the panel. */
	onPanel: string;
	/** Secondary type inside the panel. */
	onPanelMuted: string;
	text: string;
	muted: string;
	rule: string;
	accent: string;
}

/**
 * Two palettes, each with one saturated accent. The right-hand block is the
 * repeating device: at thumbnail size it is the only shape that survives, and
 * it is the same block on every card.
 */
export const THEMES: Record<ThemeName, Theme> = {
	paper: {
		bg: '#f7f4ee',
		panel: '#1c1a17',
		onPanel: '#f7f4ee',
		onPanelMuted: '#a29c92',
		text: '#1b1a17',
		muted: '#5f5b54',
		rule: '#dcd5c7',
		accent: '#b23a1f',
	},
	ink: {
		bg: '#121110',
		panel: '#f2eee4',
		onPanel: '#121110',
		onPanelMuted: '#7a7469',
		text: '#f2eee4',
		muted: '#c2bcb0',
		rule: '#3d3931',
		accent: '#e07a4b',
	},
};

export interface CardInput {
	title: string;
	description: string | null;
	/** Brand name, printed large in the right-hand panel. */
	site: string | null;
	date: string | null;
	/** Small caps label above the title: ARTICLE, NOTE, TALK. */
	eyebrow: string | null;
	author: string | null;
	/** Reading time or any short trailing fact: "8 min read", "2026-11". */
	read: string | null;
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
 *   theme=paper|ink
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

	const rawTheme = field(params, 'theme') ?? 'paper';
	const themeName = rawTheme.toLowerCase();
	if (!isThemeName(themeName)) return { ok: false, code: 'THEME_UNKNOWN' };

	return {
		ok: true,
		input: { title, description, site, date, eyebrow, author, read, theme: themeName },
	};
}
