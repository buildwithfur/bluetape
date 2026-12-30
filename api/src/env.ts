import { z } from 'zod';

/**
 * Treats an empty environment value (`FOO=`) as unset so a copied
 * `.env.example` does not fail validation.
 */
const optional = <TSchema extends z.ZodType>(schema: TSchema) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const R2_KEYS = [
  'R2_ENDPOINT',
  'R2_BUCKET',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
] as const;

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    DATABASE_URL: z.string().min(1),

    // Directory with the built web app. Present by default in production so
    // the API serves the SPA from the same origin; unset in API-only runs.
    WEB_ROOT: optional(z.string().min(1)),

    // Object storage is optional until the file routes land (L5), but an
    // incomplete R2 configuration is always a mistake, so reject it early.
    R2_ENDPOINT: optional(z.string().url()),
    R2_BUCKET: optional(z.string().min(1)),
    R2_ACCESS_KEY_ID: optional(z.string().min(1)),
    R2_SECRET_ACCESS_KEY: optional(z.string().min(1)),

    // Clerk is the selected auth provider. Both keys are optional at boot so
    // `/health` can come up while secrets are rolled out; the Clerk adapter
    // rejects protected requests with 503 auth_not_configured until both exist.
    CLERK_SECRET_KEY: optional(z.string().min(1)),
    CLERK_PUBLISHABLE_KEY: optional(z.string().min(1)),
    // Svix signing secret (`whsec_…`) for POST /api/v1/webhooks/clerk.
    CLERK_WEBHOOK_SIGNING_SECRET: optional(z.string().min(1)),

    // Recipe worker callback auth; wired when the worker routes land (L5).
    RECIPE_WORKER_SECRET: optional(z.string().min(1)),
    ALLOWED_ORIGINS: optional(z.string()),

    // Family alarms. Android phones are reached with the Firebase key (JSON),
    // iPhones with an Apple push key (.p8). Without them phones pick alarms up
    // only when the app is opened.
    FIREBASE_SERVICE_ACCOUNT: optional(z.string().min(1)),
    APNS_KEY: optional(z.string().min(1)),
    APNS_KEY_ID: optional(z.string().min(1)),
    APNS_TEAM_ID: optional(z.string().min(1)),
    APNS_TOPIC: z.string().min(1).default('io.indiego.bluetape'),
    APNS_ORIGIN: optional(z.string().url()),
  })
  .superRefine((env, ctx) => {
    const configured = R2_KEYS.filter((key) => env[key] !== undefined);
    if (configured.length > 0 && configured.length < R2_KEYS.length) {
      for (const key of R2_KEYS) {
        if (env[key] === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required when any R2_* variable is set`,
          });
        }
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment:\n${details}`);
  }

  return result.data;
}
