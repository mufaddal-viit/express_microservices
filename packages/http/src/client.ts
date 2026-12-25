import { AppError, BadGatewayError, ServiceUnavailableError } from "@ecom/errors";
import { REQUEST_ID_HEADER, requestContext } from "@ecom/logger";

export interface HttpClientOptions {
  /** e.g. http://catalog:4002 */
  baseUrl: string;
  timeoutMs?: number;
  /** Extra attempts for idempotent methods on network errors / 5xx. */
  retries?: number;
  headers?: Record<string, string>;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
}

// Retrying a POST could create two orders. Only retry methods that are safe to repeat.
const IDEMPOTENT_METHODS = new Set(["GET", "PUT", "DELETE"]);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Exponential backoff with jitter: ~100ms, ~200ms, ~400ms… */
const backoff = (attempt: number) => 100 * 2 ** (attempt - 1) + Math.random() * 50;

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function upstreamError(status: number, body: unknown, service: string): AppError {
  if (status >= 500) return new BadGatewayError(`${service} responded with ${status}`);
  // Pass 4xx errors through so the caller sees the real reason (e.g. 404 product not found).
  const error = (body as { error?: { code?: string; message?: string; details?: unknown } })?.error;
  return new AppError(
    status,
    error?.code ?? "UPSTREAM_ERROR",
    error?.message ?? `${service} responded with ${status}`,
    error?.details,
  );
}

/**
 * Client for synchronous service-to-service calls. Adds a timeout (a slow
 * dependency must never hang our request), retries, and forwards x-request-id
 * so logs from every service can be joined for one request.
 */
export function createHttpClient({
  baseUrl,
  timeoutMs = 3_000,
  retries = 2,
  headers = {},
}: HttpClientOptions) {
  const root = baseUrl.replace(/\/$/, "");
  const service = new URL(root).host;

  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const method = options.method ?? "GET";
    const url = new URL(root + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const requestId = requestContext.get()?.requestId;
    const maxAttempts = IDEMPOTENT_METHODS.has(method) ? retries + 1 : 1;

    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url, {
          method,
          headers: {
            accept: "application/json",
            ...(options.body !== undefined && { "content-type": "application/json" }),
            ...(requestId && { [REQUEST_ID_HEADER]: requestId }),
            ...headers,
            ...options.headers,
          },
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (res.status >= 500 && attempt < maxAttempts) {
          await sleep(backoff(attempt));
          continue;
        }

        const body = await parseBody(res);
        if (!res.ok) throw upstreamError(res.status, body, service);
        return body as T;
      } catch (err) {
        if (err instanceof AppError) throw err;
        // Network error or timeout.
        if (attempt >= maxAttempts) {
          throw new ServiceUnavailableError(`${service} is unavailable`, { cause: err });
        }
        await sleep(backoff(attempt));
      }
    }
  }

  return {
    request,
    get: <T>(path: string, options?: Omit<RequestOptions, "method" | "body">) =>
      request<T>(path, { ...options, method: "GET" }),
    post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) =>
      request<T>(path, { ...options, method: "POST", body }),
    put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) =>
      request<T>(path, { ...options, method: "PUT", body }),
    patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) =>
      request<T>(path, { ...options, method: "PATCH", body }),
    delete: <T>(path: string, options?: Omit<RequestOptions, "method" | "body">) =>
      request<T>(path, { ...options, method: "DELETE" }),
  };
}

export type HttpClient = ReturnType<typeof createHttpClient>;
