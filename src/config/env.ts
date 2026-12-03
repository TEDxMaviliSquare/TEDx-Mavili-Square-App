/**
 * Build-time environment flags.
 *
 * All values are read statically via import.meta.env.VITE_* so Vite can
 * dead-code-eliminate mock/demo branches during `vite build` (production).
 *
 * Only VITE_*-prefixed variables are exposed to the client bundle.
 * Never put server-side secrets here.
 */

export const IS_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
export const BUILD_TICKETS_LIVE = import.meta.env.VITE_TICKETS_LIVE === 'true';
export const ENABLE_PUSH = import.meta.env.VITE_ENABLE_PUSH === 'true';

/**
 * Public HTTPS URL of the Cloudflare Pages deployment.
 * Used to build scannable /vote/:roomCode QR codes (StageProjectorScreen) and
 * any shareable deep links. Safe to expose client-side — it's a public URL.
 *
 * Falls back to window.origin on web when not set, so local dev works
 * without any env file. Strips trailing slashes so env values with `/`
 * never produce double slashes like `//vote/4921`.
 */
export const PUBLIC_WEB_URL = (() => {
  // In dev, always use the local origin so /yt-embed.html is served by Vite.
  // In production, use the configured Cloudflare Pages domain.
  if (import.meta.env.DEV) {
    return (
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
    ).replace(/\/+$/, '');
  }
  return (
    import.meta.env.VITE_PUBLIC_WEB_URL ||
    'https://app.tedxmavilisquare.gr'
  ).replace(/\/+$/, '');
})();

/**
 * App Store deep link for the "Get the app" CTA on VoteScreen.
 * Safe to expose client-side — it's a public URL.
 */
export const APP_STORE_URL = import.meta.env.VITE_APP_STORE_URL || '#';

export type TicketsMode = 'off_season' | 'live' | 'sold_out';

/**
 * Resolve the effective ticket mode with the correct precedence:
 *   1. Saved pass (handled by caller: always 'wallet' / unlocked)
 *   2. Remote tickets_mode from Supabase live_control (cached)
 *   3. Build-time BUILD_TICKETS_LIVE fallback ('live' | 'off_season')
 *
 * @param remoteMode - Remote tickets_mode from live_control, or undefined if unknown/offline
 * @param hasCachedPass - Whether the user already has a cached/unlocked QR pass
 */
export function resolveTicketMode(
  remoteMode: TicketsMode | undefined,
  hasCachedPass: boolean
): TicketsMode {
  // Saved passes ALWAYS win - never lock existing ticket holders out
  if (hasCachedPass) return 'live';

  // Remote config wins when available
  if (remoteMode) return remoteMode;

  // Fall back to build-time default
  return BUILD_TICKETS_LIVE ? 'live' : 'off_season';
}
