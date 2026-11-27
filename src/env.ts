import { parseAllowList } from './domain/hotlink';

export interface Env {
	META_TTL_SECONDS?: string;
	CARD_TTL_SECONDS?: string;
	UPSTREAM_TIMEOUT_MS?: string;
	UPSTREAM_MAX_BYTES?: string;
	/** Comma separated domains allowed to embed cards: `example.com,*.blog.dev`. */
	ALLOWED_ORIGINS?: string;
	/** `false` rejects requests with neither `Referer` nor `Origin`. */
	HOTLINK_ALLOW_EMPTY?: string;
}

export interface Settings {
	metaTtlSeconds: number;
	cardTtlSeconds: number;
	upstreamTimeoutMs: number;
	upstreamMaxBytes: number;
	allowedOrigins: string[];
	allowEmptyReferer: boolean;
}

function positiveInt(value: string | undefined, fallback: number): number {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallback;
}

function flag(value: string | undefined, fallback: boolean): boolean {
	if (value === undefined || value.trim() === '') return fallback;
	return !/^(0|false|no|off)$/i.test(value.trim());
}

export function settingsOf(env: Env | undefined): Settings {
	return {
		metaTtlSeconds: positiveInt(env?.META_TTL_SECONDS, 600),
		cardTtlSeconds: positiveInt(env?.CARD_TTL_SECONDS, 86_400),
		upstreamTimeoutMs: positiveInt(env?.UPSTREAM_TIMEOUT_MS, 8_000),
		upstreamMaxBytes: positiveInt(env?.UPSTREAM_MAX_BYTES, 512 * 1024),
		allowedOrigins: parseAllowList(env?.ALLOWED_ORIGINS),
		// A card opened directly in a browser sends no Referer; treat that as
		// "not embedded elsewhere" rather than as an attack, unless asked to be strict.
		allowEmptyReferer: flag(env?.HOTLINK_ALLOW_EMPTY, true),
	};
}
