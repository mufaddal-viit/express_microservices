import express, { type Express } from "express";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "@ecom/errors";
import { httpLoggerMiddleware, requestIdMiddleware, type Logger } from "@ecom/logger";
import { healthRouter, type HealthChecks } from "./health.js";
import { createMetrics } from "./metrics.js";

export interface ServiceAppOptions {
  service: string;
  logger: Logger;
  healthChecks?: HealthChecks;
  /** Max JSON body size. Small default protects against memory abuse. */
  jsonLimit?: string;
  /** Parse JSON bodies. The gateway sets false: it streams bodies to services untouched. */
  parseJson?: boolean;
  /** Mount the service's routers here. */
  routes: (app: Express) => void;
}

/**
 * Creates an Express app with the same middleware stack in every service.
 * Order matters:
 *   request-id → http logger → metrics → security headers → body parser
 *   → /health, /metrics → service routes → 404 → error handler
 */
export function createServiceApp({
  service,
  logger,
  healthChecks,
  jsonLimit = "100kb",
  parseJson = true,
  routes,
}: ServiceAppOptions): Express {
  const app = express();
  const metrics = createMetrics(service);

  app.disable("x-powered-by");
  app.use(requestIdMiddleware());
  app.use(httpLoggerMiddleware(logger));
  app.use(metrics.middleware);
  app.use(helmet());
  if (parseJson) app.use(express.json({ limit: jsonLimit }));

  app.use(healthRouter(service, healthChecks));
  app.use(metrics.router);

  routes(app);

  app.use(notFoundHandler());
  app.use(errorHandler(logger));

  return app;
}
