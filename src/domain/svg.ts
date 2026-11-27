import type { CardInput, Theme } from './card';
import { THEMES } from './card';
import { escapeXml, wrapText } from './text';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** Right-hand colour block: the one shape that survives a thumbnail. */
const PANEL_X = 700;
const PANEL_TEXT_X = PANEL_X + 88;
const PANEL_TEXT_WIDTH = CARD_WIDTH - PANEL_TEXT_X - 56;

const LEFT = 88;
const CONTENT_RIGHT = PANEL_X - 40;
const CONTENT_WIDTH = CONTENT_RIGHT - LEFT;

const MARK_Y = 104;
const MARK_WIDTH = 22;
const MARK_HEIGHT = 3;
const EYEBROW_BASELINE = 140;

const HEADLINE_SIZES = [78, 68, 58] as const;
const HEADLINE_MAX_LINES = 3;
const HEADLINE_FIRST = 258;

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
			return { size, line: Math.round(size * 1.18), lines };
		}
	}
	const size = HEADLINE_SIZES[HEADLINE_SIZES.length - 1] as number;
	return { size, line: Math.round(size * 1.18), lines: wrapText(title, size, CONTENT_WIDTH, HEADLINE_MAX_LINES, true) };
}

const DESC_SIZE = 25;
const DESC_LINE = 37;
const DESC_MAX_LINES = 2;
const DESC_GAP = 40;
const DESC_CEILING = 470;

const FOOTER_BASELINE = 566;

const SITE_SIZE = 42;
const SITE_LINE = 52;
const SITE_MAX_LINES = 3;
const SITE_LAST_BASELINE = 340;
/** Accent stripe that marks the panel's inner edge. */
const STRIPE_WIDTH = 6;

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
	return escapeXml(Array.from(value).join('')).toUpperCase();
}

function panel(theme: Theme, input: CardInput, fonts: FontStacks): string[] {
	const parts = [
		`<rect x="${PANEL_X}" y="0" width="${CARD_WIDTH - PANEL_X}" height="${CARD_HEIGHT}" fill="${theme.panel}"/>`,
		`<rect x="${PANEL_X}" y="0" width="${STRIPE_WIDTH}" height="${CARD_HEIGHT}" fill="${theme.accent}"/>`,
		// Mirrors the mark above the eyebrow so both columns start on one line.
		`<rect x="${PANEL_TEXT_X}" y="${MARK_Y}" width="${MARK_WIDTH}" height="${MARK_HEIGHT}" fill="${theme.accent}"/>`,
	];

	if (input.site !== null) {
		const lines = wrapText(input.site, SITE_SIZE, PANEL_TEXT_WIDTH, SITE_MAX_LINES, false);
		const first = SITE_LAST_BASELINE - (lines.length - 1) * SITE_LINE;
		lines.forEach((line, index) => {
			parts.push(
				`<text x="${PANEL_TEXT_X}" y="${first + index * SITE_LINE}" font-family="${fonts.grotesk}" font-size="${SITE_SIZE}" font-weight="700" letter-spacing="-1" fill="${theme.onPanel}">${escapeXml(line)}</text>`,
			);
		});
	}

	if (input.date !== null) {
		parts.push(
			`<text x="${PANEL_TEXT_X}" y="${FOOTER_BASELINE}" font-family="${fonts.mono}" font-size="15" letter-spacing="1.2" fill="${theme.onPanelMuted}">${escapeXml(input.date)}</text>`,
		);
	}

	return parts;
}

function footnote(input: CardInput): string | null {
	const bits = [input.author, input.read].filter((value): value is string => value !== null);
	return bits.length === 0 ? null : bits.join(' · ');
}

/**
 * Two columns: type on the left, a solid brand block on the right. The left
 * block is optically centred between the top edge and the footer so a one-line
 * title does not leave a hole; it is clamped so it can never reach either end.
 *
 * Everything is a flat primitive — no gradient, no shadow, no rounded pill.
 */
export function renderCard(input: CardInput, options: CardFontOptions = {}): string {
	const fonts = stacksOf(options);
	const theme = THEMES[input.theme];
	const headline = fitHeadline(input.title);
	const deck =
		input.description === null ? [] : wrapText(input.description, DESC_SIZE, CONTENT_WIDTH, DESC_MAX_LINES, true);

	const headlineLast = HEADLINE_FIRST + (headline.lines.length - 1) * headline.line;
	const deckFirst = headlineLast + DESC_GAP;

	// The footer is fixed, so the deck shrinks until it clears it.
	while (deck.length > 0 && deckFirst + (deck.length - 1) * DESC_LINE > DESC_CEILING) deck.pop();

	const groupTop = input.eyebrow === null ? HEADLINE_FIRST - headline.size * 0.74 : EYEBROW_BASELINE - 20;
	const groupBottom =
		deck.length > 0
			? deckFirst + (deck.length - 1) * DESC_LINE + DESC_SIZE * 0.24
			: headlineLast + headline.size * 0.24;
	const REGION_TOP = 150;
	const REGION_BOTTOM = DESC_CEILING;
	const centred = (REGION_TOP + REGION_BOTTOM) / 2 - (groupTop + groupBottom) / 2;
	const offset = Math.round(Math.min(REGION_BOTTOM - groupBottom, Math.max(REGION_TOP - groupTop, centred)));

	const eyebrowY = EYEBROW_BASELINE + offset;
	const headlineTop = HEADLINE_FIRST + offset;
	const deckTop = headlineLast + DESC_GAP + offset;

	const parts = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" role="img">`,
		`<title>${escapeXml(input.title)}</title>`,
		`<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${theme.bg}"/>`,
		...panel(theme, input, fonts),
	];

	if (input.eyebrow !== null) {
		parts.push(
			`<rect x="${LEFT}" y="${eyebrowY - MARK_Y + 16}" width="${MARK_WIDTH}" height="${MARK_HEIGHT}" fill="${theme.accent}"/>`,
			`<text x="${LEFT}" y="${eyebrowY}" font-family="${fonts.grotesk}" font-size="15" font-weight="700" letter-spacing="3.4" fill="${theme.accent}">${upper(input.eyebrow)}</text>`,
		);
	}

	headline.lines.forEach((line, index) => {
		parts.push(
			`<text x="${LEFT}" y="${headlineTop + index * headline.line}" font-family="${fonts.grotesk}" font-size="${headline.size}" font-weight="700" letter-spacing="-2" fill="${theme.text}">${escapeXml(line)}</text>`,
		);
	});

	deck.forEach((line, index) => {
		parts.push(
			`<text x="${LEFT}" y="${deckTop + index * DESC_LINE}" font-family="${fonts.grotesk}" font-size="${DESC_SIZE}" fill="${theme.muted}">${escapeXml(line)}</text>`,
		);
	});

	const note = footnote(input);
	if (note !== null) {
		parts.push(
			`<text x="${LEFT}" y="${FOOTER_BASELINE}" font-family="${fonts.mono}" font-size="16" letter-spacing="0.6" fill="${theme.muted}">${escapeXml(note)}</text>`,
		);
	}

	parts.push('</svg>');
	return `<?xml version="1.0" encoding="UTF-8"?>${parts.join('')}`;
}
