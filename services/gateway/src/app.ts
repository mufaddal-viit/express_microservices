import cors from "cors";
import { Router } from "express";
import type { Redis } from "ioredis";
import type { AccessTokenVerifier } from "@ecom/auth";
import { NotFoundError } from "@ecom/errors";
import { createServiceApp, type HealthChecks } from "@ecom/http";
import type { Logger } from "@ecom/logger";
import { authenticate } from "./middleware/authenticate.js";
import { createRateLimiter } from "./middleware/rate-limit.js";
import { createProxyRouter } from "./proxy.js";
import { isInternalRoute, SENSITIVE_AUTH_PATHS, type ServiceRoute } from "./routes.js";

export interface GatewayDeps {
  logger: Logger;
  verifyAccessToken: AccessTokenVerifier;
  routes: ServiceRoute[];
  redis?: Redis;
  rateLimit: { windowMs: number; max: number; authMax: number };
  corsOrigins: string;
  trustProxy: number;
  upstreamTimeoutMs: number;
}

/**
 * Request flow for /api/v1/*:
 *   CORS → global rate limit → strict auth rate limit → block internal routes
 *   → verify JWT + set identity headers → proxy to the right service
 */
export function buildGateway(deps: GatewayDeps) {
  const healthChecks: HealthChecks = deps.redis ? { redis: () => deps.redis!.ping() } : {};

  const app = createServiceApp({
    service: "gateway",
    logger: deps.logger,
    healthChecks,
    parseJson: false,
    routes: (app) => {
      app.set("trust proxy", deps.trustProxy);
      app.use(
        cors({
          origin:
            deps.corsOrigins === "*" ? true : deps.corsOrigins.split(",").map((o) => o.trim()),
          credentials: true,
          exposedHeaders: ["x-request-id", "RateLimit", "RateLimit-Policy"],
        }),
      );

      const api = Router();
      const { windowMs, max, authMax } = deps.rateLimit;
      api.use(createRateLimiter({ windowMs, max, redis: deps.redis, prefix: "global" }));
      api.use(
        SENSITIVE_AUTH_PATHS,
        createRateLimiter({ windowMs, max: authMax, redis: deps.redis, prefix: "auth" }),
      );
      api.use((req, _res, next) => {
        if (isInternalRoute(req.method, req.path)) return next(new NotFoundError());
        next();
      });
      api.use(authenticate(deps.verifyAccessToken));
      api.use(
        createProxyRouter(deps.routes, { logger: deps.logger, timeoutMs: deps.upstreamTimeoutMs }),
      );

      app.use("/api/v1", api);
    },
  });

  return app;
}
