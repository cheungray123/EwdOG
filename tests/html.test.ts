import { describe, expect, it } from 'vitest';
import { attributesOf, collectFromHtml, decodeEntities } from '../src/html';
import { pickMeta } from '../src/domain/meta';

describe('html collector', () => {
	it('decodes named and numeric entities', () => {
		expect(decodeEntities('a &amp; b &lt;c&gt; &#39;q&#x2019; &unknown;')).toBe("a & b <c> 'q\u2019 &unknown;");
	});

	it('reads attributes in any order, quoted or not', () => {
		expect(attributesOf(' property="og:title" content=\'Hi\' data-x=1')).toEqual({
			property: 'og:title',
			content: 'Hi',
			'data-x': '1',
		});
	});

	it('keeps the first value of a repeated key', () => {
		const collected = collectFromHtml(
			'<meta property="og:title" content="first"><meta property="og:title" content="second">',
		);
		expect(collected.fields['og:title']).toBe('first');
	});

	it('reads canonical, icon and lang', () => {
		const collected = collectFromHtml(
			'<html lang="zh-CN"><link rel="canonical" href="/a"><link rel="icon" href="/fav.ico">',
		);
		expect(collected.lang).toBe('zh-CN');
		expect(collected.fields['#canonical']).toBe('/a');
		expect(collected.fields['#icon']).toBe('/fav.ico');
	});

	it('ignores markup inside scripts and styles', () => {
		const collected = collectFromHtml(
			'<script>var a = "<meta property=\\"og:title\\" content=\\"fake\\">";</script><title>real</title>',
		);
		expect(collected.fields['og:title']).toBeUndefined();
		expect(collected.title).toBe('real');
	});

	it('decodes and trims the title', () => {
		expect(collectFromHtml('<title>  A &amp; B  </title>').title).toBe('A & B');
	});

	it('feeds pickMeta the collector shape it expects', () => {
		const collected = collectFromHtml(
			'<html lang="en"><head><title>Page</title><meta name="twitter:title" content="Tw">' +
				'<meta property="og:description" content="Desc"><meta property="og:image" content="/img.png"></head></html>',
		);
		const meta = pickMeta({ url: 'https://example.com', finalUrl: 'https://example.com/post', collected, now: 1 });
		expect(meta.title).toBe('Tw');
		expect(meta.description).toBe('Desc');
		expect(meta.image).toBe('https://example.com/img.png');
		expect(meta.source).toBe('og');
		expect(meta.locale).toBe('en');
	});
});
