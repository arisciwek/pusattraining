export const PRODUCTION_SITE_URL = 'https://www.pusattrainingk3.com';

/**
 * Resolve the canonical origin used for `Astro.site` at build time.
 *
 * Precedence:
 *   1. SITE_URL                      (local/staging/preview override)
 *   2. VERCEL_PROJECT_PRODUCTION_URL (Vercel builds)
 *   3. PRODUCTION_SITE_URL           (plain `npm run build`)
 *
 * The fallback must stay on the production host. The CI job and the VPS
 * deploy both build without env vars, so a `.lan` fallback would leak the
 * local domain into the sitemap, canonical tags, `og:url`, and JSON-LD.
 */
export function resolveSiteUrl(env = process.env) {
  const explicit = env.SITE_URL?.trim();
  if (explicit) return explicit;

  const vercelProductionUrl = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProductionUrl) return `https://${vercelProductionUrl}`;

  return PRODUCTION_SITE_URL;
}
