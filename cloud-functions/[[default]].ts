/**
 * EdgeOne Pages Node Functions entry. The directory is the route table and
 * `[[default]]` is the multi-segment catch-all, so every public path —
 * `/card.png`, `/card.svg`, `/og.json`, `/`, `/health` — lands here with its
 * real path attached. The adapter itself lives in `edgeone/handler.ts`; this
 * file exists only because the platform requires the handler inside
 * `cloud-functions/`.
 */
export { onRequest } from '../edgeone/handler';
