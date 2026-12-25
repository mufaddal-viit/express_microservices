import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { pinoHttp } from "pino-http";
import type { Logger } from "pino";
import { requestContext } from "./context.js";

export const REQUEST_ID_HEADER = "x-request-id";

const SAFE_REQUEST_ID = /^[\w-]{1,128}$/;

/**
 * Reuses the caller's x-request-id (set by the gateway) or creates one, echoes it
 * back in the response, and runs the rest of the request inside requestContext.
 */
export function requestIdMiddleware(): RequestHandler {
  return (req, res, next) => {
    const incoming = req.header(REQUEST_ID_HEADER);
    const requestId = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader(REQUEST_ID_HEADER, requestId);
    requestContext.run({ requestId }, () => next());
  };
}

/** One structured log line per request (method, url, status, duration). */
export function httpLoggerMiddleware(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId: (req, res) => {
      const id = res.getHeader(REQUEST_ID_HEADER);
      return typeof id === "string" ? id : randomUUID();
    },
    customAttributeKeys: { reqId: "requestId" },
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
    autoLogging: { ignore: (req) => req.url === "/health" || req.url === "/metrics" },
    serializers: {
      req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  });
}
