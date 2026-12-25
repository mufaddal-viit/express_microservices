import { readFileSync } from "node:fs";
import { z } from "zod";
import { baseEnvSchema, devDefault, loadConfig } from "@ecom/config";

const schema = baseEnvSchema.extend({
  SERVICE_NAME: z.string().default("gateway"),
  PORT: devDefault(z.coerce.number().int().positive(), 8080),

  // Upstream services (Docker/K8s DNS names in production, localhost in dev).
  IDENTITY_URL: devDefault(z.url(), "http://localhost:4001"),

  JWT_PUBLIC_KEY_FILE: devDefault(z.string().min(1), "../../infra/keys/jwt-public.pem"),
  JWT_ISSUER: z.string().default("ecom-identity"),
  JWT_AUDIENCE: z.string().default("ecom-api"),

  REDIS_URL: devDefault(z.url(), "redis://localhost:6379"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100), // per IP per window
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10), // login/register/reset

  // Comma-separated allowed browser origins, or * (dev).
  CORS_ORIGINS: devDefault(z.string().min(1), "*"),
  // Number of proxies in front of us (load balancer). Needed to read the real client IP.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  UPSTREAM_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
});

export type Config = z.infer<typeof schema> & { jwtPublicKey: string };

export function getConfig(): Config {
  const env = loadConfig(schema);
  return { ...env, jwtPublicKey: readFileSync(env.JWT_PUBLIC_KEY_FILE, "utf8") };
}
