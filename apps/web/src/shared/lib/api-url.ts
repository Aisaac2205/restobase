import { APP_CONFIG } from "@/config";

/**
 * Turns a URL the API handed back into one the browser can follow. Absolute
 * URLs (an S3 presigned link) pass through; a relative one (a local storage
 * download link) is resolved against the API base, which may itself be
 * relative ("/api") or point at another origin.
 */
export function resolveApiUrl(
  url: string,
  apiBaseUrl: string = APP_CONFIG.apiBaseUrl,
  origin: string = window.location.origin,
): string {
  if (/^https?:\/\//i.test(url)) return url;
  const base = new URL(apiBaseUrl.replace(/\/*$/, "/"), origin);
  return new URL(url.replace(/^\/+/, ""), base).toString();
}
