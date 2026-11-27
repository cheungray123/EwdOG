import { describe, expect, it } from 'vitest';
import { escapeXml, measureText, plainText, truncateToWidth, wrapText } from '../src/domain/text';

describe('plainText', () => {
	it('collapses whitespace and strips control characters', () => {
		expect(plainText('  a\n\n b\t\u0000c  ')).toBe('a b c');
	});

	it('keeps CJK untouched', () => {
		expect(plainText('中文 标题')).toBe('中文 标题');
	});
});

describe('escapeXml', () => {
	it('escapes the five XML metacharacters', () => {
		expect(escapeXml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
	});
});

describe('measureText', () => {
	it('charges a full em for CJK and roughly half for latin', () => {
		expect(measureText('中', 100)).toBe(100);
		expect(measureText('ab', 100)).toBeCloseTo(110, 5);
	});
});

describe('wrapText', () => {
	it('keeps latin words whole and respects the width budget', () => {
		const lines = wrapText('the quick brown fox jumps over the lazy dog', 20, 120, 10);
		expect(lines.length).toBeGreaterThan(1);
		for (const line of lines) expect(measureText(line, 20)).toBeLessThanOrEqual(120);
		expect(lines.every((line) => !line.startsWith(' '))).toBe(true);
	});

	it('breaks CJK per character instead of per word', () => {
		const source = '中文标题需要换行处理';
		const lines = wrapText(source, 20, 60, 10);
		expect(lines.join('')).toBe(source);
		expect(lines.length).toBe(4);
		for (const line of lines) expect(Array.from(line).length).toBeLessThanOrEqual(3);
	});

	it('packs a long title into at most maxLines and ellipsises the tail', () => {
		const lines = wrapText('word '.repeat(60), 20, 200, 3);
		expect(lines).toHaveLength(3);
		expect(lines[2]?.endsWith('…')).toBe(true);
	});

	it('hard-splits a single word wider than the box', () => {
		const lines = wrapText('x'.repeat(80), 20, 60, 10);
		expect(lines.length).toBeLessThanOrEqual(10);
		for (const line of lines) expect(measureText(line, 20)).toBeLessThanOrEqual(60);
		expect(lines[lines.length - 1]?.endsWith('…')).toBe(true);
	});

	it('returns no lines for blank input', () => {
		expect(wrapText('   ', 20, 200, 3)).toEqual([]);
	});
});

describe('truncateToWidth', () => {
	it('appends an ellipsis when the text does not fit', () => {
		const cut = truncateToWidth('abcdefghij', 10, 30);
		expect(cut.endsWith('…')).toBe(true);
		expect(measureText(cut, 10)).toBeLessThanOrEqual(30);
	});

	it('leaves a fitting string alone', () => {
		expect(truncateToWidth('ab', 10, 100)).toBe('ab');
	});
});