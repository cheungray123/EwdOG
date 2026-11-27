import { describe, expect, it } from 'vitest';
import { checkHotlink, headerHost, hostAllowed, normaliseEntry, parseAllowList } from '../src/domain/hotlink';

const base = {
	referer: null as string | null,
	origin: null as string | null,
	allowList: [] as string[],
	allowEmptyReferer: true,
	selfHost: 'cards.example.com',
};

describe('normaliseEntry', () => {
	it('accepts bare hosts, URLs, ports and wildcards', () => {
		expect(normaliseEntry('example.com')).toBe('example.com');
		expect(normaliseEntry('  Example.COM ')).toBe('example.com');
		expect(normaliseEntry('https://blog.example.com:8443/posts/1')).toBe('blog.example.com');
		expect(normaliseEntry('*.example.com')).toBe('*.example.com');
		expect(normaliseEntry('*')).toBe('*');
		expect(normaliseEntry('example.com.')).toBe('example.com');
	});

	it('drops junk instead of throwing', () => {
		expect(normaliseEntry('')).toBeNull();
		expect(normaliseEntry('   ')).toBeNull();
		expect(normaliseEntry('exa mple.com')).toBeNull();
		expect(normaliseEntry('do_main.com')).toBeNull();
	});

	it('parses comma, semicolon and whitespace separated lists without duplicates', () => {
		expect(parseAllowList('a.com, b.com;*.c.com\na.com')).toEqual(['a.com', 'b.com', '*.c.com']);
		expect(parseAllowList('')).toEqual([]);
		expect(parseAllowList(undefined)).toEqual([]);
	});
});

describe('hostAllowed', () => {
	it('matches an apex entry against the apex and its subdomains', () => {
		expect(hostAllowed('example.com', ['example.com'])).toBe(true);
		expect(hostAllowed('blog.example.com', ['example.com'])).toBe(true);
		expect(hostAllowed('example.com.evil.com', ['example.com'])).toBe(false);
		expect(hostAllowed('notexample.com', ['example.com'])).toBe(false);
	});

	it('treats a wildcard entry as subdomains only', () => {
		expect(hostAllowed('blog.example.com', ['*.example.com'])).toBe(true);
		expect(hostAllowed('example.com', ['*.example.com'])).toBe(false);
	});

	it('supports the * escape hatch and rejects empty hosts', () => {
		expect(hostAllowed('anything.dev', ['*'])).toBe(true);
		expect(hostAllowed('', ['*'])).toBe(false);
	});
});

describe('headerHost', () => {
	it('extracts the host from a Referer', () => {
		expect(headerHost('https://Blog.Example.com/posts/1')).toBe('blog.example.com');
		expect(headerHost('http://127.0.0.1:8798/page')).toBe('127.0.0.1');
	});

	it('collapses privacy placeholders to null', () => {
		expect(headerHost(undefined)).toBeNull();
		expect(headerHost('')).toBeNull();
		expect(headerHost('about:client')).toBeNull();
		expect(headerHost('null')).toBeNull();
	});

	it('flags values it cannot parse', () => {
		expect(headerHost('example.com/page')).toBe('invalid');
		expect(headerHost('https://')).toBe('invalid');
	});
});

describe('checkHotlink', () => {
	it('allows the service origin itself so the debug page works', () => {
		const verdict = checkHotlink({ ...base, referer: 'https://cards.example.com/', allowList: [] });
		expect(verdict.ok).toBe(true);
	});

	it('blocks an unlisted domain when nothing is configured', () => {
		const verdict = checkHotlink({ ...base, referer: 'https://someone-else.dev/post' });
		expect(verdict).toEqual({ ok: false, code: 'HOST_NOT_ALLOWED' });
	});

	it('allows a listed domain and its subdomains', () => {
		const allowList = ['example.com'];
		expect(checkHotlink({ ...base, referer: 'https://example.com/a', allowList }).ok).toBe(true);
		expect(checkHotlink({ ...base, referer: 'https://blog.example.com/a', allowList }).ok).toBe(true);
	});

	it('blocks a look-alike domain', () => {
		const verdict = checkHotlink({ ...base, referer: 'https://example.com.evil.net/', allowList: ['example.com'] });
		expect(verdict.ok).toBe(false);
	});

	it('falls back to Origin when Referer is stripped', () => {
		expect(checkHotlink({ ...base, origin: 'https://example.com', allowList: ['example.com'] }).ok).toBe(true);
		expect(checkHotlink({ ...base, origin: 'https://evil.net', allowList: ['example.com'] }).ok).toBe(false);
	});

	it('lets a direct visit through but can be told to require a referer', () => {
		expect(checkHotlink(base).ok).toBe(true);
		expect(checkHotlink({ ...base, allowEmptyReferer: false })).toEqual({ ok: false, code: 'REFERER_REQUIRED' });
	});

	it('reports a malformed referer rather than silently allowing it', () => {
		expect(checkHotlink({ ...base, referer: 'blog.example.com/post', allowList: ['*'] })).toEqual({
			ok: false,
			code: 'REFERER_INVALID',
		});
	});
});
