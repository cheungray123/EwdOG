import { describe, expect, it } from 'vitest';
import { LIMITS, parseCardQuery } from '../src/domain/card';

const parse = (query: string) => parseCardQuery(new URLSearchParams(query));

describe('parseCardQuery', () => {
	it('requires a title', () => {
		expect(parse('')).toEqual({ ok: false, code: 'TITLE_REQUIRED' });
		expect(parse('title=%20%20')).toEqual({ ok: false, code: 'TITLE_REQUIRED' });
	});

	it('accepts the defaults', () => {
		expect(parse('title=Hello')).toEqual({
			ok: true,
			input: {
				title: 'Hello',
				description: null,
				site: null,
				date: null,
				eyebrow: null,
				author: null,
				read: null,
				url: null,
				theme: 'paper',
			},
		});
	});

	it('supports the short aliases', () => {
		const result = parse('t=Hello&desc=World&kind=Note');
		expect(result.ok && result.input).toMatchObject({ title: 'Hello', description: 'World', eyebrow: 'Note' });
	});

	it('normalises whitespace inside values', () => {
		const result = parse('title=%20%20a%20%20%20b%20%20&site=%E4%B8%AD%20%20%E6%96%87');
		expect(result.ok && result.input).toMatchObject({ title: 'a b', site: '中 文' });
	});

	it('rejects over-long fields', () => {
		expect(parse(`title=${'a'.repeat(LIMITS.title + 1)}`)).toEqual({ ok: false, code: 'TITLE_TOO_LONG' });
		expect(parse(`title=a&description=${'a'.repeat(LIMITS.description + 1)}`)).toEqual({
			ok: false,
			code: 'DESCRIPTION_TOO_LONG',
		});
		expect(parse(`title=a&site=${'a'.repeat(LIMITS.site + 1)}`)).toEqual({ ok: false, code: 'SITE_TOO_LONG' });
		expect(parse(`title=a&date=${'a'.repeat(LIMITS.date + 1)}`)).toEqual({ ok: false, code: 'DATE_TOO_LONG' });
		expect(parse(`title=a&eyebrow=${'a'.repeat(LIMITS.eyebrow + 1)}`)).toEqual({
			ok: false,
			code: 'EYEBROW_TOO_LONG',
		});
		expect(parse(`title=a&author=${'a'.repeat(LIMITS.author + 1)}`)).toEqual({
			ok: false,
			code: 'AUTHOR_TOO_LONG',
		});
		expect(parse(`title=a&read=${'a'.repeat(LIMITS.read + 1)}`)).toEqual({ ok: false, code: 'READ_TOO_LONG' });
	});

	it('reads author, reading time and the by alias', () => {
		const result = parse('title=a&author=Alex%20Chen&read=8%20min%20read');
		expect(result.ok && result.input).toMatchObject({ author: 'Alex Chen', read: '8 min read' });
		expect(parse('title=a&by=Sam').ok && parse('title=a&by=Sam')).toMatchObject({ input: { author: 'Sam' } });
	});

	it('reads the link address and its link alias', () => {
		const result = parse('title=a&url=https%3A%2F%2Fa.dev%2Fpost');
		expect(result.ok && result.input).toMatchObject({ url: 'https://a.dev/post' });
		expect(parse('title=a&link=a.dev%2Fpost').ok && parse('title=a&link=a.dev%2Fpost')).toMatchObject({
			input: { url: 'a.dev/post' },
		});
	});

	it('rejects an over-long link address', () => {
		expect(parse(`title=a&url=${'a'.repeat(LIMITS.url + 1)}`)).toEqual({ ok: false, code: 'URL_TOO_LONG' });
	});

	it('accepts the allowed themes case-insensitively', () => {
		const result = parse('title=a&theme=INK');
		expect(result.ok && result.input.theme).toBe('ink');
	});

	it('rejects unknown themes', () => {
		expect(parse('title=a&theme=neon')).toEqual({ ok: false, code: 'THEME_UNKNOWN' });
	});

	it('ignores unknown parameters', () => {
		const result = parse('title=a&width=9999&align=center');
		expect(result.ok).toBe(true);
	});
});
