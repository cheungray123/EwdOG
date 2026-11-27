import { mkdir, writeFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import type { CardInput } from '../src/domain/card';
import { renderCardPng } from '../src/png';

const ARTIFACTS = new URL('./.artifacts/', import.meta.url);

const card: CardInput = {
	title: 'Create beautiful OG images for free.',
	description: 'Open source tool trusted by developers worldwide.',
	site: 'og-cards',
	date: '2026-11-24',
	eyebrow: 'product',
	author: 'Alex Chen',
	read: '8 min read',
	url: 'og-cards.dev/blog/og-images',
	theme: 'paper',
};

function dimensions(png: Uint8Array): { width: number; height: number } {
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
	return { width: view.getUint32(16), height: view.getUint32(20) };
}

describe('png renderer', () => {
	it('renders a 1200x630 png without touching the network', async () => {
		const { png, fontSource } = await renderCardPng(card, { remote: false });
		// PNG magic.
		expect([...png.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		expect(dimensions(png)).toEqual({ width: 1200, height: 630 });
		expect(png.byteLength).toBeGreaterThan(4_000);
		expect(fontSource).toBe('fallback');
	});

	it('is deterministic: same card, same bytes', async () => {
		const first = await renderCardPng(card, { remote: false });
		const second = await renderCardPng(card, { remote: false });
		expect(Buffer.from(first.png).equals(Buffer.from(second.png))).toBe(true);
	});

	it('changes pixels when the theme changes', async () => {
		const paper = await renderCardPng({ ...card, theme: 'paper' }, { remote: false });
		const ink = await renderCardPng({ ...card, theme: 'ink' }, { remote: false });
		expect(Buffer.from(paper.png).equals(Buffer.from(ink.png))).toBe(false);
	});

	// `OG_TEST_REMOTE=1 npx vitest run tests/png.test.ts` checks the real
	// Google Fonts subset path and drops samples in tests/.artifacts/.
	it.runIf(process.env['OG_TEST_REMOTE'] === '1')('renders Chinese through the remote subset', async () => {
		const cjk: CardInput = {
			...card,
			title: '标题排版到版心，其余留给空白',
			description: '左侧一条实色脊椎，右边满高品牌块。',
			eyebrow: '技术',
			author: '陈文',
			read: '8 分钟',
			site: 'og-cards',
		};
		const result = await renderCardPng(cjk);
		expect(result.fontSource).toBe('remote');
		await mkdir(ARTIFACTS, { recursive: true });
		await writeFile(new URL('card-zh-paper.png', ARTIFACTS), result.png);
		await writeFile(new URL('card-zh-ink.png', ARTIFACTS), (await renderCardPng({ ...cjk, theme: 'ink' })).png);
		await writeFile(new URL('card-en-paper.png', ARTIFACTS), (await renderCardPng(card)).png);
	});
});
