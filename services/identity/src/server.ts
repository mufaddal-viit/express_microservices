import { createAccessTokenSigner } from "@ecom/auth";
import { startServer } from "@ecom/http";
import { createLogger } from "@ecom/logger";
import { buildApp } from "./app.js";
import { getConfig } from "./config.js";
import { createDb } from "./db.js";

async function main() {
  const config = getConfig(); // crashes here (on purpose) if env is invalid
  const logger = createLogger({
    service: config.SERVICE_NAME,
    level: config.LOG_LEVEL,
    pretty: config.NODE_ENV === "development",
  });

  const db = createDb(config.DATABASE_URL);
  const signAccessToken = await createAccessTokenSigner(config.jwtPrivateKey, {
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
    expiresInSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
  });

  const app = buildApp({
    db,
    logger,
    signAccessToken,
    accessTokenTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: config.REFRESH_TOKEN_TTL_DAYS,
    logDevTokens: config.NODE_ENV === "development",
  });

  startServer({
    app,
    port: config.PORT,
    logger,
    onShutdown: () => db.$disconnect(),
  });
}

main().catch((err: unknown) => {
  process.stderr.write(`Failed to start identity service:\n${String(err)}\n`);
  process.exit(1);
});
