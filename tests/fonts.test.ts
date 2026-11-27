import { describe, expect, it } from 'vitest';
import { charactersOf, loadFonts } from '../src/fonts';

describe('font selection', () => {
	it('dedupes painted characters and always adds space and ellipsis', () => {
		const characters = charactersOf(['你好 你好', null, 'ab', 'a']);
		expect([...new Set(characters)].sort()).toEqual([...new Set(['你', '好', ' ', 'a', 'b', '…'])].sort());
	});

	it('stops before the Google Fonts URL stops being a subset request', () => {
		const long = Array.from({ length: 2_000 }, (_, index) => String.fromCodePoint(0x4e00 + index)).join('');
		const characters = charactersOf([long]);
		// 3000 encoded characters / 9 bytes per CJK character ≈ 333.
		expect([...characters].length).toBeLessThan(400);
		expect(encodeURIComponent(characters).length).toBeLessThan(3_100);
	});

	it('ships a usable latin fallback without any network', async () => {
		const { fonts, source, family } = await loadFonts(['Hello', null], { remote: false });
		expect(source).toBe('fallback');
		expect(family).toBe('Noto Sans');
		expect(fonts.map((font) => font.weight)).toEqual([400, 700]);
		for (const font of fonts) {
			const head = new Uint8Array(font.data, 0, 4);
			// TrueType outlines: 0x00010000. Anything else means the base64 blob broke.
			expect([...head]).toEqual([0x00, 0x01, 0x00, 0x00]);
			expect(font.data.byteLength).toBeGreaterThan(8_000);
		}
	});
});
