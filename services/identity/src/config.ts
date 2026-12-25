import { readFileSync } from "node:fs";
import { z } from "zod";
import { baseEnvSchema, devDefault, loadConfig } from "@ecom/config";

const schema = baseEnvSchema.extend({
  SERVICE_NAME: z.string().default("identity"),
  PORT: devDefault(z.coerce.number().int().positive(), 4001),
  DATABASE_URL: devDefault(
    z.url(),
    "postgresql://ecom:ecom_dev_password@localhost:5432/identity_db?schema=public",
  ),
  // Path to the PEM file (in Kubernetes, a Secret mounted as a file).
  JWT_PRIVATE_KEY_FILE: devDefault(z.string().min(1), "../../infra/keys/jwt-private.pem"),
  JWT_ISSUER: z.string().default("ecom-identity"),
  JWT_AUDIENCE: z.string().default("ecom-api"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900), // 15 min
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
});

export type Config = z.infer<typeof schema> & { jwtPrivateKey: string };

export function getConfig(): Config {
  const env = loadConfig(schema);
  return { ...env, jwtPrivateKey: readFileSync(env.JWT_PRIVATE_KEY_FILE, "utf8") };
}
