import type { RequestHandler } from "express";
import { Router } from "express";
import { collectDefaultMetrics, Histogram, Registry } from "prom-client";

export interface Metrics {
  registry: Registry;
  middleware: RequestHandler;
  router: Router;
}

/**
 * Prometheus metrics: Node.js defaults (memory, event loop lag, GC) plus
 * http_request_duration_seconds, which gives us Rate, Errors and Duration (RED).
 */
export function createMetrics(service: string): Metrics {
  const registry = new Registry();
  registry.setDefaultLabels({ service });
  collectDefaultMetrics({ register: registry });

  const httpDuration = new Histogram({
    name: "http_request_duration_seconds",
    help: "HTTP request duration in seconds",
    labelNames: ["method", "route", "status_code"] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry],
  });

  const middleware: RequestHandler = (req, res, next) => {
    if (req.path === "/metrics" || req.path === "/health") return next();
    const end = httpDuration.startTimer();
    res.on("finish", () => {
      // Use the route *pattern* (/products/:id), never the raw URL: raw URLs
      // create one time series per id and blow up Prometheus memory.
      // res.locals.metricsRoute lets non-router handlers (e.g. the gateway proxy) label themselves.
      const route =
        (res.locals.metricsRoute as string | undefined) ??
        (req.route?.path ? `${req.baseUrl}${String(req.route.path)}` : "unmatched");
      end({ method: req.method, route, status_code: String(res.statusCode) });
    });
    next();
  };

  const router = Router();
  router.get("/metrics", async (_req, res) => {
    res.setHeader("Content-Type", registry.contentType);
    res.send(await registry.metrics());
  });

  return { registry, middleware, router };
}
