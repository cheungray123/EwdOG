import type { CardInput } from './card';
import { THEMES } from './card';
import { escapeXml, wrapText } from './text';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const M = 88;
const CONTENT_WIDTH = CARD_WIDTH - M * 2;

/** Top band: the one shape that survives a thumbnail. */
const BAND_HEIGHT = 76;
const BAND_BASELINE = 47;

const HEADLINE_SIZES = [80, 70, 60] as const;
const HEADLINE_MAX_LINES = 3;
const HEADLINE_FIRST = 300;

interface Headline {
	size: number;
	line: number;
	lines: string[];
}

/**
 * Type scale by fit: the biggest size that holds the title in three lines wins.
 * Only when even the smallest size cannot hold it does the ellipsis appear.
 */
function fitHeadline(title: string): Headline {
	for (const size of HEADLINE_SIZES) {
		const lines = wrapText(title, size, CONTENT_WIDTH, HEADLINE_MAX_LINES, true);
		if (!lines.some((line) => line.endsWith('\u2026'))) {
			return { size, line: Math.round(size * 1.16), lines };
		}
	}
	const size = HEADLINE_SIZES[HEADLINE_SIZES.length - 1] as number;
	return { size, line: Math.round(size * 1.16), lines: wrapText(title, size, CONTENT_WIDTH, HEADLINE_MAX_LINES, true) };
}

const DESC_SIZE = 26;
const DESC_LINE = 38;
const DESC_MAX_LINES = 2;
const DESC_GAP = 44;

/** The title/deck group is optically centred inside this region and clamped. */
const REGION_TOP = 200;
const REGION_BOTTOM = 500;

const RULE_Y = 540;
const FOOTER_BASELINE = 584;

/** Background arcs bleed off the bottom-right corner, behind everything. */
const ARC_RADII = [150, 230, 310, 390] as const;
const ARC_OPACITY = '0.1';

const GROTESK = "'Helvetica Neue',Inter,Arial,'PingFang SC','Microsoft YaHei',system-ui,sans-serif";
const MONO = "ui-monospace,'SFMono-Regular',Consolas,'Liberation Mono',monospace";

/** Overrides for renderers that draw with a font they ship (resvg in the PNG route). */
export interface CardFontOptions {
	/** Font stack for display and body type. */
	grotesk?: string;
	/** Font stack for the small facts in the footer. */
	mono?: string;
}

interface FontStacks {
	grotesk: string;
	mono: string;
}

function stacksOf(options: CardFontOptions): FontStacks {
	return { grotesk: options.grotesk ?? GROTESK, mono: options.mono ?? MONO };
}

function upper(value: string): string {
	return escapeXml(Array.from(value).join('').toUpperCase());
}

/** Links print without the protocol: `https://a.dev/b` → `a.dev/b`. */
function displayUrl(url: string): string {
	return url.replace(/^https?:\/\//i, '');
}

function footLine(input: CardInput): string | null {
	const bits = [input.author, input.read, input.date].filter((value): value is string => value !== null);
	return bits.length === 0 ? null : bits.join(' \u00b7 ');
}

/**
 * Banner layout in three horizontal zones, strictly colourless: a solid band
 * on top (eyebrow, site title), a big left-aligned headline with an optional
 * deck in the middle, and a hairline footer (byline · date on the left, the
 * link address on the right). Concentric hairline arcs bleed off the
 * bottom-right corner behind everything.
 *
 * Everything is a flat primitive — no gradient, no shadow, no rounded pill.
 */
export function renderCard(input: CardInput, options: CardFontOptions = {}): string {
	const fonts = stacksOf(options);
	const theme = THEMES[input.theme];
	const headline = fitHeadline(input.title);
	const deck =
		input.description === null ? [] : wrapText(input.description, DESC_SIZE, CONTENT_WIDTH, DESC_MAX_LINES, true);

	const headLast = HEADLINE_FIRST + (headline.lines.length - 1) * headline.line;
	const deckFirst = headLast + DESC_GAP;
	const groupTop = input.eyebrow === null ? HEADLINE_FIRST - headline.size * 0.72 : 208;
	const groupBottom =
		deck.length > 0 ? deckFirst + (deck.length - 1) * DESC_LINE : headLast;
	const offset = Math.round(
		Math.min(
			REGION_BOTTOM - groupBottom,
			Math.max(REGION_TOP - groupTop, (REGION_TOP + REGION_BOTTOM) / 2 - (groupTop + groupBottom) / 2),
		),
	);

	const b = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" role="img">`,
		`<title>${escapeXml(input.title)}</title>`,
		`<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${theme.bg}"/>`,
	];

	for (const radius of ARC_RADII) {
		b.push(
			`<circle cx="${CARD_WIDTH}" cy="${CARD_HEIGHT}" r="${radius}" fill="none" stroke="${theme.text}" stroke-opacity="${ARC_OPACITY}" stroke-width="1"/>`,
		);
	}

	b.push(`<rect width="${CARD_WIDTH}" height="${BAND_HEIGHT}" fill="${theme.band}"/>`);
	if (input.eyebrow !== null) {
		b.push(
			`<text x="${M}" y="${BAND_BASELINE}" font-family="${fonts.grotesk}" font-size="17" font-weight="700" letter-spacing="3.6" fill="${theme.onBand}">${upper(input.eyebrow)}</text>`,
		);
	}
	if (input.site !== null) {
		b.push(
			`<text x="${CARD_WIDTH - M}" y="${BAND_BASELINE}" text-anchor="end" font-family="${fonts.grotesk}" font-size="17" font-weight="700" fill="${theme.onBandMuted}">${escapeXml(input.site)}</text>`,
		);
	}

	headline.lines.forEach((line, index) => {
		b.push(
			`<text x="${M}" y="${HEADLINE_FIRST + offset + index * headline.line}" font-family="${fonts.grotesk}" font-size="${headline.size}" font-weight="700" letter-spacing="-2" fill="${theme.text}">${escapeXml(line)}</text>`,
		);
	});

	deck.forEach((line, index) => {
		b.push(
			`<text x="${M}" y="${deckFirst + offset + index * DESC_LINE}" font-family="${fonts.grotesk}" font-size="${DESC_SIZE}" fill="${theme.muted}">${escapeXml(line)}</text>`,
		);
	});

	b.push(`<rect x="${M}" y="${RULE_Y}" width="${CONTENT_WIDTH}" height="1" fill="${theme.rule}"/>`);
	const note = footLine(input);
	if (note !== null) {
		b.push(
			`<text x="${M}" y="${FOOTER_BASELINE}" font-family="${fonts.mono}" font-size="16" letter-spacing="0.6" fill="${theme.muted}">${escapeXml(note)}</text>`,
		);
	}
	if (input.url !== null) {
		b.push(
			`<text x="${CARD_WIDTH - M}" y="${FOOTER_BASELINE}" text-anchor="end" font-family="${fonts.mono}" font-size="16" letter-spacing="0.6" fill="${theme.muted}">${escapeXml(displayUrl(input.url))}</text>`,
		);
	}

	b.push('</svg>');
	return `<?xml version="1.0" encoding="UTF-8"?>${b.join('')}`;
}
