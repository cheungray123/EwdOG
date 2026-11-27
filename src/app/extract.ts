import type { Collected, PageMeta } from '../domain/meta';
import { pickMeta } from '../domain/meta';
import { safeRedirect } from '../domain/place';
import { collectFromHtml } from '../html';
import { AppError } from './errors';

export interface ExtractOptions {
	fetchImpl: typeof fetch;
	timeoutMs: number;
	maxBytes: number;
	now: number;
	maxRedirects?: number;
}

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

const REQUEST_HEADERS: Record<string, string> = {
	accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
	'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
	'user-agent': 'og-cards/1.0 (+https://github.com/) preview fetcher',
};

interface BodyRead {
	html: string;
	truncated: boolean;
}

/** Reads at most `maxBytes`; a 40 MB page must not become a memory problem. */
async function readCapped(response: Response, maxBytes: number): Promise<BodyRead> {
	if (response.body === null) return { html: '', truncated: false };
	const reader = response.body.getReader();
	const decoder = new TextDecoder('utf-8');
	let html = '';
	let read = 0;
	let truncated = false;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		read += value.byteLength;
		if (read > maxBytes) {
			truncated = true;
			html += decoder.decode(value, { stream: true });
			await reader.cancel();
			break;
		}
		html += decoder.decode(value, { stream: true });
	}
	html += decoder.decode();
	return { html, truncated };
}

export async function extractPage(start: URL, options: ExtractOptions): Promise<PageMeta> {
	const maxRedirects = options.maxRedirects ?? 3;
	let current = start;
	const signal = AbortSignal.timeout(options.timeoutMs);

	for (let hop = 0; hop <= maxRedirects; hop += 1) {
		let response: Response;
		try {
			response = await options.fetchImpl(current.toString(), {
				redirect: 'manual',
				headers: REQUEST_HEADERS,
				signal,
			});
		} catch (error) {
			const name = error instanceof Error ? error.name : '';
			const message = error instanceof Error ? error.message : 'unknown';
			console.error('upstream-fetch-failed', { name, message: message.slice(0, 200) });
			throw new AppError(name === 'TimeoutError' || name === 'AbortError' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE');
		}

		if (REDIRECT_STATUS.has(response.status)) {
			const location = response.headers.get('location');
			if (location === null) throw new AppError('UPSTREAM_REDIRECT_INVALID');
			const next = safeRedirect(current, location);
			if (!next.ok) throw new AppError(next.code);
			current = next.url;
			continue;
		}

		if (!response.ok) throw new AppError('UPSTREAM_STATUS');

		const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
		if (!contentType.includes('html')) throw new AppError('UPSTREAM_NOT_HTML');

		const declared = Number(response.headers.get('content-length') ?? '0');
		if (Number.isFinite(declared) && declared > options.maxBytes * 4) {
			throw new AppError('UPSTREAM_TOO_LARGE');
		}

		const { html, truncated } = await readCapped(response, options.maxBytes);
		const collected: Collected = await collectFromHtml(html);
		const meta = pickMeta({ url: start.toString(), finalUrl: current.toString(), collected, now: options.now });
		if (truncated) meta.warnings.push('BODY_TRUNCATED');
		return meta;
	}

	throw new AppError('UPSTREAM_TOO_MANY_REDIRECTS');
}
