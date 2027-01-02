/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const EMAIL = "maria@example.com";
const PASSWORD = "correct-horse-é";
// PASSWORD as hashed by @convex-dev/auth 0.0.94, which used lucia's Scrypt.
const LEGACY_HASH =
  "00cbb351eaa1a6eca2dc9290f58c9bf6:48fb6f39d30df39426849a38526dd8d2f09c9fb76a63d9c924e27bb3abab68bcfc72dafc06ba31b4f34338232e4bac29f33905b5f3bb6b241d6f2f7bb88637bd";

const sentCodes: string[] = [];

beforeAll(async () => {
  const { privateKey } = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", privateKey));
  const base64 = btoa(String.fromCharCode(...pkcs8));

  // convex/auth.ts reads these when it is first imported by convex-test.
  vi.stubEnv(
    "JWT_PRIVATE_KEY",
    `-----BEGIN PRIVATE KEY-----\n${base64}\n-----END PRIVATE KEY-----`,
  );
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("SITE_URL", "https://bluetape.example.com");
  vi.stubEnv("AUTH_RESEND_KEY", "test-key");
  vi.stubEnv("AUTH_EMAIL_FROM", "auth@example.com");
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const code = (JSON.parse(init.body).text as string).match(/\b\d{6}\b/)?.[0];
    if (code) sentCodes.push(code);
    return new Response("{}");
  });
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    for (const [provider, accountId] of [
      ["password", EMAIL],
      ["username-password", "maria@username.invalid"],
    ]) {
      const userId = await ctx.db.insert("users", { email: accountId });
      await ctx.db.insert("authAccounts", {
        userId,
        provider,
        providerAccountId: accountId,
        secret: LEGACY_HASH,
        emailVerified: accountId,
      });
    }
  });
  const signIn = async (provider: string, params: Record<string, string>) => {
    const result = await t.action(api.auth.signIn, { provider, params });
    return Boolean(result.tokens);
  };
  return { signIn };
}

const accounts = [
  ["password", { email: EMAIL }],
  ["username-password", { username: "maria" }],
] as const;

describe("password accounts", () => {
  it.each(accounts)("accepts existing %s hashes", async (provider, id) => {
    const { signIn } = await setup();
    expect(await signIn(provider, { ...id, password: PASSWORD, flow: "signIn" })).toBe(true);
  });

  it.each(accounts)(
    "locks %s after repeated guesses through sign-up",
    async (provider, id) => {
      const { signIn } = await setup();
      for (let attempt = 0; attempt < 15; attempt++) {
        await expect(
          signIn(provider, { ...id, password: `wrong-guess-${attempt}`, flow: "signUp" }),
        ).rejects.toThrow();
      }
      await expect(
        signIn(provider, { ...id, password: PASSWORD, flow: "signUp" }),
      ).rejects.toThrow("too many failed attempts");
    },
  );

  it("resets a password with an emailed code", async () => {
    const { signIn } = await setup();
    expect(await signIn("password", { email: EMAIL, flow: "reset" })).toBe(false);
    expect(
      await signIn("password", {
        email: EMAIL,
        flow: "reset-verification",
        code: sentCodes.at(-1)!,
        newPassword: "new-password",
      }),
    ).toBe(true);
    expect(
      await signIn("password", { email: EMAIL, password: "new-password", flow: "signIn" }),
    ).toBe(true);
  });

  it("verifies a new email account", async () => {
    const { signIn } = await setup();
    const email = "New@example.com";
    expect(
      await signIn("password", {
        email,
        password: "long-enough",
        displayName: "New",
        flow: "signUp",
      }),
    ).toBe(false);
    expect(
      await signIn("password", { email, code: sentCodes.at(-1)!, flow: "email-verification" }),
    ).toBe(true);
  });
});
