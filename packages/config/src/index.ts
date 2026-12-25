import { existsSync } from "node:fs";
import { z } from "zod";

/**
 * Env vars every service needs. Services extend this:
 *   const schema = baseEnvSchema.extend({ DATABASE_URL: z.url() });
 */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  SERVICE_NAME: z.string().min(1),
  PORT: z.coerce.number().int().positive(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;

/**
 * Local-dev convenience: use `value` when the variable is missing, EXCEPT in
 * production, where it stays required. So `pnpm dev` works with zero setup,
 * but a production deploy with a missing variable still fails fast.
 *   DATABASE_URL: devDefault(z.url(), "postgres://ecom:...@localhost:5432/identity_db")
 */
export function devDefault<T extends z.ZodType>(schema: T, value: z.input<T>) {
  if (process.env.NODE_ENV === "production") return schema;
  return schema.default(value as never);
}

export class ConfigError extends Error {
  override name = "ConfigError";
}

/**
 * Validates env vars at startup (fail fast). A service with a missing or invalid
 * variable must crash on boot, not on the first request that needs it.
 * In non-production, loads `.env` from the working directory if it exists.
 */
export function loadConfig<T extends z.ZodType>(
  schema: T,
  env: NodeJS.ProcessEnv = process.env,
): z.infer<T> {
  if (env === process.env && process.env.NODE_ENV !== "production" && existsSync(".env")) {
    process.loadEnvFile(".env");
  }

  const result = schema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new ConfigError(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
