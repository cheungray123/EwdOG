/**
 * EdgeOne Pages Node Functions entry. The directory is the route table; the
 * file name is the route. `[default]` (single optional segment) compiles to
 * `/:default?`, which matches both `/` and every single-segment path the app
 * serves — `/card.png`, `/card.svg`, `/card`, `/og.png`, `/og.json`, `/health`.
 *
 * `[[default]]` (multi-segment catch-all) would NOT work here: the generated
 * function matcher explicitly lets empty paths fall through to 404, so a
 * multi-segment catch-all can never receive the domain root. All our paths are
 * single-segment, so the optional catch-all covers everything.
 *
 * The adapter itself lives in `edgeone/handler.ts`; this file exists only
 * because the platform requires the handler inside `cloud-functions/`.
 */
export { onRequest } from '../edgeone/handler';
