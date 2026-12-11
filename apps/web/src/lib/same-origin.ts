const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * M4: a request that changes something must come from this site's own pages. SameSite=Lax cookies
 * alone still let a page on a sibling subdomain post to the API. Better Auth checks /api/auth itself.
 */
export function allowedRequest(method: string, pathname: string, headers: Headers): boolean {
  if (SAFE.has(method.toUpperCase())) return true;
  if (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) return true;
  // The website's server posts orders here with a shared secret (checked in the route), not a cookie.
  if (pathname === "/api/intake" || pathname.startsWith("/api/intake/")) return true;
  const origin = headers.get("origin");
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false; // "null" and other opaque origins
  }
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host");
  return Boolean(host) && originHost === host;
}
