import { AppError } from './errors';
import { checkHotlink } from '../domain/hotlink';
import type { Settings } from '../env';

/** Minimal slice of a request that the guard needs (plain fetch Request works). */
export interface GuardRequest {
	header(name: string): string | undefined;
	url: string;
}

/**
 * Throws `AppError(403 …)` when the caller's page is not on the allow-list.
 * Applied before any parsing or caching so a blocked host never warms the cache.
 */
export function assertHotlink(request: GuardRequest, settings: Settings): void {
	const selfHost = new URL(request.url).hostname;
	const verdict = checkHotlink({
		referer: request.header('referer'),
		origin: request.header('origin'),
		allowList: settings.allowedOrigins,
		allowEmptyReferer: settings.allowEmptyReferer,
		selfHost,
	});
	if (!verdict.ok) throw new AppError(verdict.code);
}
