import { describe, expect, it } from 'vitest';
import type { CardInput } from '../src/domain/card';
import { CARD_HEIGHT, CARD_WIDTH, renderCard } from '../src/domain/svg';

const base: CardInput = {
	title: 'Hello',
	description: null,
	site: null,
	date: null,
	eyebrow: null,
	author: null,
	read: null,
	url: null,
	theme: 'paper',
};

const full: CardInput = {
	title: 'Create beautiful OG images for free.',
	description: 'Open source tool trusted by developers worldwide',
	site: 'og-cards',
	date: '2026-11-24',
	eyebrow: 'TECHNOLOGY',
	author: 'Alex Chen',
	read: '8 min read',
	url: 'https://og-cards.dev/blog/og-images',
	theme: 'paper',
};

const count = (svg: string, pattern: RegExp): number => svg.match(pattern)?.length ?? 0;
const texts = (svg: string): string[] =>
	[...svg.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map((match) => `${match[1]}>${match[2]}</text>`);
const yOf = (tag: string): number => Number(/y="(-?\d+)"/.exec(tag)?.[1]);
const smallestHeadlineSize = (tags: string[]): number =>
	Math.min(...tags.map((tag) => Number(/font-size="(\d+)"/.exec(tag)?.[1])).filter((size) => size >= 50));

describe('renderCard', () => {
	it('emits a 1200x630 svg carrying the title', () => {
		const svg = renderCard(base);
		expect(svg.startsWith('<?xml')).toBe(true);
		expect(svg).toContain(`width="${CARD_WIDTH}" height="${CARD_HEIGHT}"`);
		expect(svg).toContain('viewBox="0 0 1200 630"');
		expect(svg).toContain('>Hello</text>');
		expect(svg).toContain('<title>Hello</title>');
		expect(svg.endsWith('</svg>')).toBe(true);
	});

	it('stays flat: no gradients, filters, patterns or rounded corners', () => {
		const svg = renderCard(full);
		expect(svg).not.toContain('Gradient');
		expect(svg).not.toContain('<filter');
		expect(svg).not.toContain('<pattern');
		expect(svg).not.toContain('rx=');
	});

	it('draws the top band edge to edge', () => {
		const svg = renderCard(base);
		expect(svg).toContain(`<rect width="${CARD_WIDTH}" height="76" fill="#141414"`);
	});

	it('prints the eyebrow on the band, uppercase, and drops it when absent', () => {
		const svg = renderCard(full);
		expect(svg).toContain('>TECHNOLOGY</text>');
		expect(svg).toContain('letter-spacing="3.6"');
		const tag = texts(svg).find((candidate) => candidate.includes('>TECHNOLOGY</text>'));
		expect(yOf(tag ?? '')).toBe(47);
		expect(renderCard(base)).not.toContain('letter-spacing="3.6"');
	});

	it('right-aligns the site title on the band and omits it when absent', () => {
		const svg = renderCard(full);
		const tag = texts(svg).find((candidate) => candidate.includes('>og-cards</text>'));
		expect(tag).toContain('text-anchor="end"');
		expect(tag).toContain(`x="${CARD_WIDTH - 88}"`);
		expect(yOf(tag ?? '')).toBe(47);
		expect(count(renderCard({ ...full, site: null }), /text-anchor="end"/g)).toBe(1); // url remains
	});

	it('right-aligns the link address without the protocol and omits it when absent', () => {
		const svg = renderCard(full);
		const tag = texts(svg).find((candidate) => candidate.includes('>og-cards.dev/blog/og-images</text>'));
		expect(tag).toContain('text-anchor="end"');
		expect(yOf(tag ?? '')).toBe(584);
		expect(renderCard({ ...full, url: 'example.com/post' })).toContain('>example.com/post</text>');
		expect(renderCard({ ...full, url: null })).not.toContain('og-cards.dev');
	});

	it('bleeds four concentric hairline arcs off the bottom-right corner', () => {
		const svg = renderCard(base);
		const arcs = svg.match(/<circle cx="1200" cy="630" r="\d+" fill="none" stroke="#141414" stroke-opacity="0.1"/g) ?? [];
		expect(arcs.length).toBe(4);
		expect(svg).toContain('r="150"');
		expect(svg).toContain('r="390"');
	});

	it('joins author, reading time and date on one footer line', () => {
		const joined = 'Alex Chen \u00b7 8 min read \u00b7 2026-11-24';
		expect(texts(renderCard(full)).some((tag) => tag.includes(`>${joined}</text>`))).toBe(true);
		expect(texts(renderCard({ ...full, read: null, date: null })).some((tag) => tag.includes('>Alex Chen</text>'))).toBe(true);
		expect(renderCard({ ...full, date: null })).not.toContain('>2026-11-24</text>');
		expect(renderCard(base)).not.toContain('font-size="16"');
	});

	it('escapes user text instead of injecting markup', () => {
		const svg = renderCard({ ...full, title: 'A & B <script>alert(1)</script>', author: '"quoted"' });
		expect(svg).toContain('&amp;');
		expect(svg).toContain('&lt;script&gt;');
		expect(svg).not.toContain('<script>');
		expect(svg).toContain('&quot;quoted&quot;');
	});

	it('escapes an eyebrow even after uppercasing it', () => {
		const svg = renderCard({ ...base, eyebrow: 'a&b' });
		expect(svg).toContain('>A&amp;B</text>');
		expect(svg).not.toContain('&AMP;');
	});

	it('is deterministic for the same input', () => {
		expect(renderCard(full)).toBe(renderCard(full));
	});

	it('inverts the palette for the ink theme', () => {
		const paper = renderCard({ ...full, theme: 'paper' });
		const ink = renderCard({ ...full, theme: 'ink' });
		expect(paper).toContain('fill="#ffffff"');
		expect(paper).toContain('fill="#141414"');
		expect(ink).toContain('fill="#0a0a0a"');
		expect(ink).toContain('fill="#fafafa"');
		expect(ink).toContain('stroke="#fafafa"');
	});

	it('steps the title down the type scale before truncating', () => {
		const tags = texts(renderCard({ ...base, title: 'a '.repeat(60) }));
		expect(tags.some((tag) => tag.includes('\u2026'))).toBe(false);
		const size = smallestHeadlineSize(tags);
		expect([60, 70, 80]).toContain(size);
		expect(size).toBeLessThan(80); // too long for the top of the scale
	});

	it('truncates only when even the smallest size overflows', () => {
		const svg = renderCard({ ...base, title: 'lorem ipsum '.repeat(40) });
		expect(svg).toContain('\u2026');
		expect(count(svg, /font-size="60"/g)).toBe(3);
	});

	it('keeps the deck above the footer region and at most two lines', () => {
		const svg = renderCard({ ...base, title: 'long headline '.repeat(20), description: 'deck '.repeat(20) });
		const deck = texts(svg).filter((tag) => tag.includes('font-size="26"'));
		expect(deck.length).toBeGreaterThan(0);
		expect(deck.length).toBeLessThanOrEqual(2);
		for (const tag of deck) expect(yOf(tag)).toBeLessThanOrEqual(500);
	});

	it('keeps every headline and deck line clear of the footer rule', () => {
		const svg = renderCard({ ...full, title: 'a '.repeat(200), description: 'b '.repeat(60) });
		const bodies = texts(svg).filter((tag) => /font-size="(80|26)"/.test(tag));
		expect(bodies.length).toBeGreaterThan(0);
		for (const tag of bodies) expect(yOf(tag)).toBeLessThanOrEqual(500);
	});

	it('centres the title block so short and long titles share a rhythm', () => {
		const firstHeadline = (svg: string): number =>
			yOf(texts(svg).find((tag) => tag.includes('x="88"') && tag.includes('font-weight="700"')) ?? '');
		expect(firstHeadline(renderCard({ ...full, title: 'a '.repeat(200) }))).toBeLessThan(
			firstHeadline(renderCard({ ...base, title: 'Hi' })),
		);
	});
});
