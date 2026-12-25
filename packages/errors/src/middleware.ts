import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import type { Logger } from "@ecom/logger";
import { REQUEST_ID_HEADER } from "@ecom/logger";
import { AppError, InternalError, NotFoundError, ValidationError } from "./app-error.js";

export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

/** Errors thrown by express.json() (invalid JSON, body too large) carry status + type. */
function isBodyParserError(err: unknown): err is { status: number; type: string; message: string } {
  return (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    "type" in err &&
    typeof (err as { status: unknown }).status === "number"
  );
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    return new ValidationError(
      "Request validation failed",
      err.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    );
  }
  if (isBodyParserError(err) && err.status < 500) {
    return err.type === "entity.parse.failed"
      ? new AppError(400, "INVALID_JSON", "Malformed JSON body")
      : new AppError(err.status, "BAD_REQUEST", err.message);
  }
  return new InternalError("Internal server error", { cause: err });
}

/** Mount after all routes: unknown route → 404 in the standard format. */
export function notFoundHandler(): RequestHandler {
  return (req, _res, next) => next(new NotFoundError(`Route ${req.method} ${req.path} not found`));
}

/** Mount last. Single place that turns any thrown error into an HTTP response. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, _req, res, next) => {
    const appError = toAppError(err);

    if (appError.statusCode >= 500) {
      logger.error({ err }, "Unhandled error");
    } else {
      logger.warn({ code: appError.code, message: appError.message }, "Request failed");
    }

    if (res.headersSent) return next(err);

    const requestId = res.getHeader(REQUEST_ID_HEADER);
    const body: ErrorResponseBody = {
      error: {
        code: appError.code,
        // Never expose internal error messages (stack traces, SQL, etc.) to clients.
        message: appError.statusCode >= 500 ? "Internal server error" : appError.message,
        ...(appError.details !== undefined && { details: appError.details }),
        ...(typeof requestId === "string" && { requestId }),
      },
    };
    res.status(appError.statusCode).json(body);
  };
}
