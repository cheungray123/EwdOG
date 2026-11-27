import { describe, expect, it } from 'vitest';
import { isBlockedHost, safeRedirect, safeTarget } from '../src/domain/place';

describe('isBlockedHost', () => {
	it('blocks loopback, private and reserved literals', () => {
		for (const host of [
			'localhost',
			'127.0.0.1',
			'10.1.2.3',
			'172.20.0.1',
			'192.168.1.1',
			'169.254.169.254',
			'100.64.0.1',
			'0.0.0.0',
			'255.255.255.255',
			'[::1]',
			'::ffff:127.0.0.1',
			'fd00::1',
			'2130706433',
			'service.internal',
			'printer.local',
			'intranet',
			'',
		]) {
			expect(isBlockedHost(host), host).toBe(true);
		}
	});

	it('allows ordinary public hosts', () => {
		for (const host of ['example.com', 'sub.example.co.uk', '9.9.9.9', 'evil-localhost.com']) {
			expect(isBlockedHost(host), host).toBe(false);
		}
	});
});

describe('safeTarget', () => {
	it('accepts a normal https url and drops the fragment', () => {
		const result = safeTarget('https://example.com/post?x=1#frag');
		expect(result.ok && result.url.toString()).toBe('https://example.com/post?x=1');
	});

	it('rejects non-http schemes', () => {
		for (const raw of ['file:///etc/passwd', 'ftp://example.com', 'javascript:alert(1)', 'data:text/html,<b>']) {
			expect(safeTarget(raw)).toEqual({ ok: false, code: 'SCHEME_UNSUPPORTED' });
		}
	});

	it('rejects credentials in the url', () => {
		expect(safeTarget('https://user:pass@example.com')).toEqual({ ok: false, code: 'CREDENTIALS_IN_URL' });
	});

	it('rejects blocked hosts and odd ports', () => {
		expect(safeTarget('http://127.0.0.1:8080/x')).toEqual({ ok: false, code: 'HOST_BLOCKED' });
		expect(safeTarget('https://example.com:6379/')).toEqual({ ok: false, code: 'PORT_BLOCKED' });
		expect(safeTarget('https://example.com:8443/ok').ok).toBe(true);
	});

	it('rejects empty, malformed and over-long urls', () => {
		expect(safeTarget('')).toEqual({ ok: false, code: 'URL_INVALID' });
		expect(safeTarget(null)).toEqual({ ok: false, code: 'URL_INVALID' });
		expect(safeTarget('not a url')).toEqual({ ok: false, code: 'URL_INVALID' });
		expect(safeTarget(`https://example.com/${'a'.repeat(2100)}`)).toEqual({ ok: false, code: 'URL_TOO_LONG' });
	});
});

describe('safeRedirect', () => {
	const from = new URL('https://example.com/post');

	it('resolves relative locations', () => {
		const result = safeRedirect(from, '/next');
		expect(result.ok && result.url.toString()).toBe('https://example.com/next');
	});

	it('re-checks the redirect target', () => {
		expect(safeRedirect(from, 'http://169.254.169.254/latest/meta-data')).toEqual({
			ok: false,
			code: 'HOST_BLOCKED',
		});
	});
});
