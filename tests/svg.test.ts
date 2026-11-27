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

	it('stays flat: no gradients, filters, patterns or transparency', () => {
		const svg = renderCard(full);
		expect(svg).not.toContain('Gradient');
		expect(svg).not.toContain('<filter');
		expect(svg).not.toContain('<pattern');
		expect(svg).not.toContain('opacity');
		expect(svg).not.toContain('rx=');
	});

	it('fills the right-hand panel edge to edge', () => {
		const svg = renderCard(base);
		expect(svg).toContain('<rect x="700" y="0" width="500" height="630"');
		expect(svg).toContain('fill="#1c1a17"');
		expect(svg).toContain('<rect x="700" y="0" width="6" height="630" fill="#b23a1f"');
	});

	it('sets the brand name large inside the panel, vertically centred', () => {
		const lines = texts(renderCard(full)).filter((tag) => tag.includes('font-size="42"'));
		expect(lines.length).toBe(1);
		expect(lines[0]).toContain('>og-cards</text>');
		expect(yOf(lines[0] ?? '')).toBe(340);
	});

	it('wraps a long brand upward from its anchor line', () => {
		const lines = texts(renderCard({ ...full, site: 'the long brand name of a studio' })).filter((tag) =>
			tag.includes('font-size="42"'),
		);
		expect(lines.length).toBeGreaterThan(1);
		expect(yOf(lines[lines.length - 1] ?? '')).toBe(340);
		expect(yOf(lines[0] ?? '')).toBeLessThan(340);
	});

	it('omits the brand and the date when they are not given', () => {
		const svg = renderCard({ ...full, site: null, date: null });
		expect(count(svg, /font-size="42"/g)).toBe(0);
		expect(svg).not.toContain('>2026-11-24</text>');
	});

	it('prints the date at the foot of the panel, aligned with the byline', () => {
		const dateTag = texts(renderCard(full)).find((tag) => tag.includes('>2026-11-24</text>'));
		expect(yOf(dateTag ?? '')).toBe(566);
		expect(renderCard({ ...full, date: null })).not.toContain('>2026-11-24</text>');
	});

	it('prints the eyebrow with its accent mark, uppercase', () => {
		const svg = renderCard(full);
		expect(svg).toContain('>TECHNOLOGY</text>');
		expect(svg).toContain('letter-spacing="3.4"');
		expect(svg).toContain('height="3" fill="#b23a1f"');
		expect(renderCard(base)).not.toContain('letter-spacing="3.4"');
	});

	it('joins author and reading time on one footer line', () => {
		const joined = 'Alex Chen \u00b7 8 min read';
		expect(texts(renderCard(full)).some((tag) => tag.includes(`>${joined}</text>`))).toBe(true);
		expect(texts(renderCard({ ...full, read: null })).some((tag) => tag.includes('>Alex Chen</text>'))).toBe(true);
		expect(renderCard(base)).not.toContain('font-size="16"');
	});

	it('escapes user text instead of injecting markup', () => {
		const svg = renderCard({ ...full, title: 'A & B <script>alert(1)</script>', author: '"quoted"' });
		expect(svg).toContain('&amp;');
		expect(svg).toContain('&lt;script&gt;');
		expect(svg).not.toContain('<script>');
		expect(svg).toContain('&quot;quoted&quot;');
	});

	it('is deterministic for the same input', () => {
		expect(renderCard(full)).toBe(renderCard(full));
	});

	it('inverts the palette for the ink theme', () => {
		const paper = renderCard({ ...full, theme: 'paper' });
		const ink = renderCard({ ...full, theme: 'ink' });
		expect(paper).toContain('fill="#f7f4ee"');
		expect(paper).toContain('fill="#1c1a17"');
		expect(ink).toContain('fill="#121110"');
		expect(ink).toContain('fill="#f2eee4"');
	});

	it('steps the title down the type scale before truncating', () => {
		const tags = texts(renderCard({ ...base, title: 'Create beautiful OG images for free.' }));
		expect(tags.some((tag) => tag.includes('\u2026'))).toBe(false);
		const size = smallestHeadlineSize(tags);
		expect([58, 68, 78]).toContain(size);
		expect(size).toBeLessThan(78); // too long for the top of the scale
	});

	it('truncates only when even the smallest size overflows', () => {
		const svg = renderCard({ ...base, title: 'lorem ipsum '.repeat(40) });
		expect(svg).toContain('\u2026');
		expect(count(svg, /font-size="58"/g)).toBe(3);
	});

	it('keeps the deck above the footer, or drops it', () => {
		const svg = renderCard({ ...base, title: 'long headline '.repeat(20), description: 'deck '.repeat(20) });
		const deck = texts(svg).filter((tag) => tag.includes('font-size="25"'));
		for (const tag of deck) expect(yOf(tag)).toBeLessThanOrEqual(470);
		expect(deck.length).toBeLessThanOrEqual(2);
	});

	it('keeps every left-column line clear of the footer', () => {
		const svg = renderCard({ ...full, title: 'a '.repeat(200), description: 'b '.repeat(60) });
		const bodies = texts(svg).filter((tag) => /font-size="(78|25)"/.test(tag) && !/y="(-?\d+)"[^>]*/.exec(tag)?.input?.includes('x="788"'));
		expect(bodies.length).toBeGreaterThan(0);
		for (const tag of bodies) {
			expect(yOf(tag)).toBeLessThan(566);
		}
	});

	it('centres the left block so short and long titles share a rhythm', () => {
		const firstHeadline = (svg: string): number =>
			yOf(texts(svg).find((tag) => tag.includes('x="88"') && tag.includes('font-weight="700"')) ?? '');
		expect(firstHeadline(renderCard({ ...full, title: 'a '.repeat(200) }))).toBeLessThan(
			firstHeadline(renderCard({ ...base, title: 'Hi' })),
		);
	});
});
