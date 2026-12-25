import { Redis } from "ioredis";
import { createAccessTokenVerifier } from "@ecom/auth";
import { startServer } from "@ecom/http";
import { createLogger } from "@ecom/logger";
import { buildGateway } from "./app.js";
import { getConfig } from "./config.js";
import { buildRouteTable } from "./routes.js";

async function main() {
  const config = getConfig();
  const logger = createLogger({
    service: config.SERVICE_NAME,
    level: config.LOG_LEVEL,
    pretty: config.NODE_ENV === "development",
  });

  const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
  redis.on("error", (err) => logger.warn({ err: err.message }, "Redis connection error"));

  const verifyAccessToken = await createAccessTokenVerifier(config.jwtPublicKey, {
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
  });

  const app = buildGateway({
    logger,
    verifyAccessToken,
    routes: buildRouteTable({ identity: config.IDENTITY_URL }),
    redis,
    rateLimit: {
      windowMs: config.RATE_LIMIT_WINDOW_MS,
      max: config.RATE_LIMIT_MAX,
      authMax: config.AUTH_RATE_LIMIT_MAX,
    },
    corsOrigins: config.CORS_ORIGINS,
    trustProxy: config.TRUST_PROXY,
    upstreamTimeoutMs: config.UPSTREAM_TIMEOUT_MS,
  });

  startServer({
    app,
    port: config.PORT,
    logger,
    onShutdown: async () => {
      await redis.quit();
    },
  });
}

main().catch((err: unknown) => {
  process.stderr.write(`Failed to start gateway:\n${String(err)}\n`);
  process.exit(1);
});
