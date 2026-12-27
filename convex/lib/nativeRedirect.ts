/**
 * OAuth destination allowlist shared by the web and Android clients.
 *
 * The Android app completes Google sign-in in a Custom Tab and must receive
 * the verification `code` via a deep link, so the stock "same site only"
 * rule needs one narrow exception: the app's auth callback URL.
 * Everything else keeps the default Convex Auth behavior (relative paths
 * and URLs under SITE_URL only).
 */

/** Deep link the Android app registers for OAuth completion. */
export const ANDROID_AUTH_CALLBACK = "com.bluetape.app://auth-callback";

export function resolveOAuthRedirect(
  redirectTo: string | undefined,
  siteUrl: string,
): string {
  const base = siteUrl.replace(/\/$/, "");
  if (redirectTo === undefined) return base;
  // Native Android app — exact match only, no path/query smuggling.
  if (redirectTo === ANDROID_AUTH_CALLBACK) return redirectTo;
  if (redirectTo.startsWith("?") || redirectTo.startsWith("/")) {
    return `${base}${redirectTo}`;
  }
  if (redirectTo.startsWith(base)) {
    const after = redirectTo[base.length];
    if (after === undefined || after === "?" || after === "/") {
      return redirectTo;
    }
  }
  throw new Error(
    `Invalid redirectTo ${redirectTo} for configured SITE_URL: ${base}`,
  );
}
