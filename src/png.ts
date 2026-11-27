import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import type { CardInput } from './domain/card';
import { CARD_HEIGHT, CARD_WIDTH, renderCard } from './domain/svg';
import { decodeEntities } from './html';
import { loadFonts, type FontSet } from './fonts';

/**
 * PNG for the clients that refuse SVG (Twitter/X is the one that matters).
 *
 * The card is *not* laid out twice: `renderCard` already produced an exact
 * 1200×630 SVG, and resvg just rasterises it with the font bytes fetched for
 * this card. Same geometry, same line breaks, same colours as the SVG endpoint —
 * only the glyphs differ (Noto instead of the reader's system font), and the
 * footer, which asks for a monospace stack, comes out in the sans face resvg
 * has.
 *
 * resvg only accepts font *files*, so the subsets are written to the function's
 * /tmp once per (characters, weight) and reused afterwards.
 */

const FONT_DIR = join(tmpdir(), 'og-cards-fonts');
const WRITTEN = new Map<string, string>();
const WRITTEN_LIMIT = 64;

const TEXT_TAG = /<text[^>]*>([\s\S]*?)<\/text>/g;

/**
 * Characters the card actually paints, read back out of the SVG: that way the
 * separator and the uppercased eyebrow are covered too, not just the query
 * parameters. Anything missing from the subset comes out as a tofu box.
 */
function paintedText(input: CardInput): string[] {
	const svg = renderCard(input);
	return Array.from(svg.matchAll(TEXT_TAG), (match) => decodeEntities(match[1] ?? ''));
}

export interface PngResult {
	png: Uint8Array;
	fontSource: 'remote' | 'fallback';
}

async function materialise(fontSet: FontSet): Promise<string[]> {
	const paths: string[] = [];
	for (const font of fontSet.fonts) {
		const id = `${fontSet.key}-${font.weight}`;
		const cached = WRITTEN.get(id);
		if (cached !== undefined) {
			paths.push(cached);
			continue;
		}

		await mkdir(FONT_DIR, { recursive: true });
		const path = join(FONT_DIR, `${id}.ttf`);
		await writeFile(path, new Uint8Array(font.data));
		WRITTEN.set(id, path);
		paths.push(path);

		while (WRITTEN.size > WRITTEN_LIMIT) {
			const oldest = WRITTEN.keys().next();
			if (oldest.done === true) break;
			const [staleId, stalePath] = [oldest.value, WRITTEN.get(oldest.value)];
			WRITTEN.delete(staleId);
			if (stalePath !== undefined) await unlink(stalePath).catch(() => undefined);
		}
	}
	return paths;
}

export interface RenderPngOptions {
	/** `false` skips the Google Fonts subset fetch (tests, air-gapped runs). */
	remote?: boolean;
	timeoutMs?: number;
}

export async function renderCardPng(input: CardInput, options: RenderPngOptions = {}): Promise<PngResult> {
	const fontSet = await loadFonts(
		[...paintedText(input), `${CARD_WIDTH}x${CARD_HEIGHT}`],
		options,
	);
	const fontFiles = await materialise(fontSet);

	// The named family first, then the generic one, so a renamed upstream font
	// still resolves through `defaultFontFamily` instead of vanishing.
	const stack = `${fontSet.family},sans-serif`;
	const svg = renderCard(input, { grotesk: stack, mono: `${fontSet.family},monospace` });

	const png = new Resvg(svg, {
		fitTo: { mode: 'width', value: CARD_WIDTH },
		font: {
			loadSystemFonts: false,
			fontFiles,
			defaultFontFamily: fontSet.family,
		},
	})
		.render()
		.asPng();

	return { png, fontSource: fontSet.source };
}
