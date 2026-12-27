import { describe, expect, it } from "vitest";
import {
  ANDROID_AUTH_CALLBACK,
  resolveOAuthRedirect,
} from "./nativeRedirect";

const SITE = "https://example-app-123.convex.site";

describe("resolveOAuthRedirect", () => {
  it("defaults to the site URL", () => {
    expect(resolveOAuthRedirect(undefined, SITE)).toBe(SITE);
    expect(resolveOAuthRedirect(undefined, `${SITE}/`)).toBe(SITE);
  });

  it("allows the exact Android deep link", () => {
    expect(resolveOAuthRedirect(ANDROID_AUTH_CALLBACK, SITE)).toBe(
      ANDROID_AUTH_CALLBACK,
    );
  });

  it("keeps default same-site behavior", () => {
    expect(resolveOAuthRedirect("/dashboard", SITE)).toBe(
      `${SITE}/dashboard`,
    );
    expect(resolveOAuthRedirect("?code=abc", SITE)).toBe(`${SITE}?code=abc`);
    expect(resolveOAuthRedirect(`${SITE}/login`, SITE)).toBe(
      `${SITE}/login`,
    );
  });

  it("rejects everything else", () => {
    expect(() => resolveOAuthRedirect("https://evil.com", SITE)).toThrow();
    expect(() =>
      resolveOAuthRedirect(`${SITE}.evil.com`, SITE),
    ).toThrow();
    expect(() =>
      resolveOAuthRedirect("com.bluetape.app://other", SITE),
    ).toThrow();
    expect(() =>
      resolveOAuthRedirect(`${ANDROID_AUTH_CALLBACK}/extra`, SITE),
    ).toThrow();
    expect(() => resolveOAuthRedirect("javascript:alert(1)", SITE)).toThrow();
  });
});
