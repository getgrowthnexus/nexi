import { createHash, timingSafeEqual } from "node:crypto";

/**
 * True when the request carries the website's shared secret as "Authorization: Bearer <secret>".
 * With no secret configured, every request is refused, so the endpoint is off until it is set.
 */
export function intakeAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 24 || !header?.startsWith("Bearer ")) return false;
  const given = createHash("sha256").update(header.slice(7)).digest();
  const want = createHash("sha256").update(secret).digest();
  return timingSafeEqual(given, want);
}
