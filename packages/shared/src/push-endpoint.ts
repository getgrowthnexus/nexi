/**
 * M9: a push subscription's endpoint is a URL the server will POST to, so only the real browser
 * push services are accepted (Chrome/Edge/Android: FCM, Firefox: Mozilla, Safari: Apple, Windows: WNS).
 * Anything else (an internal address, another site) is refused when saving and skipped when sending.
 */
const EXACT_HOSTS = new Set(["fcm.googleapis.com", "android.googleapis.com", "web.push.apple.com"]);
const HOST_SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

export function isPushServiceEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return EXACT_HOSTS.has(host) || HOST_SUFFIXES.some((s) => host.endsWith(s));
}
