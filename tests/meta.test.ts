import { describe, expect, it } from 'vitest';
import type { Collected } from '../src/domain/meta';
import { pickMeta } from '../src/domain/meta';

function page(fields: Record<string, string>, title = '', lang: string | null = null): Collected {
	return { fields, title, lang };
}

const base = { url: 'https://ex.com/a', finalUrl: 'https://ex.com/a', now: 1_700_000_000_000 };

describe('pickMeta', () => {
	it('prefers og:* and reports the source', () => {
		const meta = pickMeta({
			...base,
			collected: page(
				{
					'og:title': 'OG title',
					'og:description': 'OG desc',
					'og:image': '/img.png',
					'og:site_name': 'Ex',
					'og:type': 'article',
					'og:locale': 'zh_CN',
				},
				'HTML title',
			),
		});
		expect(meta).toMatchObject({
			title: 'OG title',
			description: 'OG desc',
			image: 'https://ex.com/img.png',
			siteName: 'Ex',
			type: 'article',
			locale: 'zh_CN',
			source: 'og',
			warnings: [],
		});
	});

	it('falls back to twitter:* when og is missing', () => {
		const meta = pickMeta({
			...base,
			collected: page({ 'twitter:title': 'Tw', 'twitter:image': 'https://cdn.ex.com/t.png' }),
		});
		expect(meta).toMatchObject({ title: 'Tw', source: 'twitter', warnings: ['NO_DESCRIPTION'] });
	});

	it('falls back to plain html as the last resort', () => {
		const meta = pickMeta({
			...base,
			collected: page({ description: 'plain', '#canonical': '/c', '#icon': '/favicon.ico' }, 'Plain page'),
		});
		expect(meta).toMatchObject({
			title: 'Plain page',
			description: 'plain',
			source: 'html',
			canonical: 'https://ex.com/c',
			icon: 'https://ex.com/favicon.ico',
		});
	});

	it('uses the hostname when the page has no title at all', () => {
		const meta = pickMeta({ ...base, collected: page({}) });
		expect(meta.title).toBe('ex.com');
		expect(meta.warnings).toContain('TITLE_FALLBACK');
		expect(meta.source).toBe('html');
	});

	it('resolves relative images against the final url, not the requested one', () => {
		const meta = pickMeta({
			url: 'https://ex.com/old',
			finalUrl: 'https://ex.com/blog/post',
			now: 1,
			collected: page({ 'og:title': 't', 'og:image': 'cover.png' }),
		});
		expect(meta.image).toBe('https://ex.com/blog/cover.png');
		expect(meta.url).toBe('https://ex.com/old');
		expect(meta.finalUrl).toBe('https://ex.com/blog/post');
	});

	it('clips an over-long title and description', () => {
		const meta = pickMeta({
			...base,
			collected: page({ 'og:title': 'a'.repeat(400), 'og:description': 'b'.repeat(900) }),
		});
		expect(meta.title.length).toBeLessThanOrEqual(200);
		expect(meta.title.endsWith('…')).toBe(true);
		expect(meta.description?.length).toBeLessThanOrEqual(500);
	});

	it('keeps the document language when og:locale is absent', () => {
		const meta = pickMeta({ ...base, collected: page({ 'og:title': 't' }, '', 'zh-CN') });
		expect(meta.locale).toBe('zh-CN');
	});
});
