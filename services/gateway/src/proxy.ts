import type { ServerResponse } from "node:http";
import type { Socket } from "node:net";
import type { Request, RequestHandler, Response } from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import type { Logger } from "@ecom/logger";
import { REQUEST_ID_HEADER } from "@ecom/logger";
import { matchRoute, type ServiceRoute } from "./routes.js";

function sendError(res: ServerResponse | Socket, status: number, code: string, message: string) {
  if (!("writeHead" in res)) {
    res.destroy();
    return;
  }
  if (res.headersSent) {
    res.end();
    return;
  }
  const requestId = res.getHeader(REQUEST_ID_HEADER);
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: { code, message, requestId } }));
}

/**
 * One reverse proxy per upstream service. The body is streamed through untouched
 * (no JSON parsing at the gateway: faster, and services enforce their own limits).
 */
export function createProxyRouter(
  routes: ServiceRoute[],
  { logger, timeoutMs }: { logger: Logger; timeoutMs: number },
): RequestHandler {
  const proxies = new Map<string, RequestHandler>();

  for (const route of routes) {
    proxies.set(
      route.prefix,
      createProxyMiddleware<Request, Response>({
        target: route.target,
        changeOrigin: true,
        xfwd: true, // adds X-Forwarded-For/Proto so services know the real client
        proxyTimeout: timeoutMs, // slow upstream → 504 instead of hanging forever
        on: {
          proxyReq: (proxyReq, _req, res) => {
            // Propagate the request id so all services log the same id.
            const id = res.getHeader(REQUEST_ID_HEADER);
            if (typeof id === "string") proxyReq.setHeader(REQUEST_ID_HEADER, id);
          },
          error: (err, req, res) => {
            const code = (err as NodeJS.ErrnoException).code;
            logger.error({ err, target: route.target, url: req.url }, "Upstream request failed");
            if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "EHOSTUNREACH") {
              sendError(res, 503, "SERVICE_UNAVAILABLE", "Service unavailable");
            } else if (code === "ECONNRESET") {
              // proxyTimeout aborts the upstream socket, which surfaces as ECONNRESET.
              sendError(res, 504, "GATEWAY_TIMEOUT", "Upstream service timed out");
            } else {
              sendError(res, 502, "BAD_GATEWAY", "Upstream service error");
            }
          },
        },
      }),
    );
  }

  return (req, res, next) => {
    const route = matchRoute(routes, req.path);
    if (!route) return next(); // → 404 from the error handler
    res.locals.metricsRoute = `${route.prefix}/*`;
    return proxies.get(route.prefix)!(req, res, next);
  };
}
