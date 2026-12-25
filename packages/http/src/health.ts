import { Router } from "express";

/** A dependency check, e.g. `postgres: () => prisma.$queryRaw\`SELECT 1\``. Throw = down. */
export type HealthChecks = Record<string, () => Promise<unknown>>;

const CHECK_TIMEOUT_MS = 2_000;

function withTimeout(promise: Promise<unknown>, ms: number): Promise<unknown> {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms).unref()),
  ]);
}

/**
 * GET /health → 200 when every dependency responds, 503 otherwise.
 * Load balancers / Kubernetes use this to stop sending traffic to a broken instance.
 */
export function healthRouter(service: string, checks: HealthChecks = {}): Router {
  const router = Router();

  router.get("/health", async (_req, res) => {
    const entries = await Promise.all(
      Object.entries(checks).map(async ([name, check]) => {
        try {
          await withTimeout(check(), CHECK_TIMEOUT_MS);
          return [name, "up"] as const;
        } catch {
          return [name, "down"] as const;
        }
      }),
    );
    const results = Object.fromEntries(entries);
    const healthy = entries.every(([, status]) => status === "up");

    res.status(healthy ? 200 : 503).json({
      status: healthy ? "ok" : "degraded",
      service,
      uptime: Math.round(process.uptime()),
      checks: results,
    });
  });

  return router;
}
