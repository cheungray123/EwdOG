export interface PageMeta {
	/** The URL as requested. */
	url: string;
	/** Where the redirect chain ended up. */
	finalUrl: string;
	title: string;
	description: string | null;
	image: string | null;
	siteName: string | null;
	type: string | null;
	locale: string | null;
	canonical: string | null;
	icon: string | null;
	/** Which family the values came from; `html` means plain <title>/<meta>. */
	source: 'og' | 'twitter' | 'html';
	fetchedAt: number;
	warnings: string[];
}

export interface Collected {
	/** Lowercased property/name -> content. */
	fields: Record<string, string>;
	title: string;
	lang: string | null;
}

const TITLE_LIMIT = 200;
const TEXT_LIMIT = 500;

function clean(value: string | undefined): string | null {
	if (value === undefined) return null;
	const normalized = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
	return normalized === '' ? null : normalized;
}

function first(fields: Record<string, string>, keys: string[]): string | null {
	for (const key of keys) {
		const value = clean(fields[key]);
		if (value !== null) return value;
	}
	return null;
}

function absolute(value: string | null, base: string): string | null {
	if (value === null) return null;
	try {
		return new URL(value, base).toString();
	} catch {
		return null;
	}
}

function clip(value: string | null, limit: number): string | null {
	if (value === null || value.length <= limit) return value;
	return `${value.slice(0, limit - 1).trimEnd()}…`;
}

/**
 * Precedence per field: `og:*` -> `twitter:*` -> plain HTML. Platforms disagree
 * on which one wins, so the response reports both the chosen values and the
 * family they came from instead of hiding the decision.
 */
export function pickMeta(input: {
	url: string;
	finalUrl: string;
	collected: Collected;
	now: number;
}): PageMeta {
	const { fields, title, lang } = input.collected;
	const warnings: string[] = [];

	const ogTitle = first(fields, ['og:title']);
	const twitterTitle = first(fields, ['twitter:title']);
	const htmlTitle = clean(title);

	const chosenTitle = clip(ogTitle ?? twitterTitle ?? htmlTitle, TITLE_LIMIT);
	const image = absolute(first(fields, ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image']), input.finalUrl);
	const description = clip(
		first(fields, ['og:description', 'twitter:description', 'description']),
		TEXT_LIMIT,
	);

	let fallbackTitle: string | null = null;
	if (chosenTitle === null) {
		try {
			fallbackTitle = new URL(input.finalUrl).hostname;
		} catch {
			fallbackTitle = input.url;
		}
		warnings.push('TITLE_FALLBACK');
	}
	if (image === null) warnings.push('NO_IMAGE');
	if (description === null) warnings.push('NO_DESCRIPTION');

	const hasOg =
		ogTitle !== null ||
		fields['og:description'] !== undefined ||
		fields['og:image'] !== undefined ||
		fields['og:image:url'] !== undefined ||
		fields['og:image:secure_url'] !== undefined;
	const hasTwitter = twitterTitle !== null || fields['twitter:description'] !== undefined;

	return {
		url: input.url,
		finalUrl: input.finalUrl,
		title: chosenTitle ?? fallbackTitle ?? input.finalUrl,
		description,
		image,
		siteName: first(fields, ['og:site_name', 'application-name']),
		type: first(fields, ['og:type']),
		locale: first(fields, ['og:locale']) ?? clean(lang ?? undefined),
		canonical: absolute(first(fields, ['#canonical']), input.finalUrl),
		icon: absolute(first(fields, ['#icon']), input.finalUrl),
		source: hasOg ? 'og' : hasTwitter ? 'twitter' : 'html',
		fetchedAt: input.now,
		warnings,
	};
}
