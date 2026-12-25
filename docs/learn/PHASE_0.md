# Phase 0: What We Built & Why

## 1. Monorepo (pnpm workspaces + Turborepo)

All 8 services and shared libraries live in **one repo**.

| File                  | What it does                                                                                                                                                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm-workspace.yaml` | Tells pnpm that `packages/*` and `services/*` are separate packages. `allowBuilds` lets esbuild run its install script (pnpm blocks install scripts by default, which is a supply-chain safety feature). |
| `package.json` (root) | Dev tools only, plus scripts that call Turbo                                                                                                                                                             |
| `turbo.json`          | Task graph: `build` depends on `^build`, so a package's dependencies build first. Caches results: an unchanged package isn't rebuilt.                                                                    |
| `tsconfig.base.json`  | One strict TS config every package extends                                                                                                                                                               |
| `eslint.config.mjs`   | Lint rules; `no-console` is an error, so everyone uses the logger                                                                                                                                        |
| `.prettierrc`         | Code formatting                                                                                                                                                                                          |

**Why a monorepo?** You change a shared package and all services pick it up at once, with one PR and one CI run. Google, Uber and others do this. The trade-off is that you need tooling (Turbo) to keep builds fast.

**`workspace:*`**: `"@ecom/logger": "workspace:*"` links to the local package instead of downloading it from npm.

**Version notes:** TypeScript is pinned to 6.0 because typescript-eslint doesn't support TS 7 yet. TS 6 no longer loads Node's type definitions by default, so the base tsconfig sets `"types": ["node"]`.

---

## 2. Shared packages (`packages/`)

Each package is written once and used by all 8 services. That way every service logs, fails and shuts down **the same way**.

### `@ecom/config`: fail fast on bad config

```ts
const config = loadConfig(baseEnvSchema.extend({ DATABASE_URL: z.url() }));
```

- Validates `process.env` with Zod **at startup**.
- A missing `DATABASE_URL` crashes on boot with a clear list of problems, not 3 hours later on the first DB query.
- Turns strings into the right types (`PORT: "4001"` becomes `4001`).

### `@ecom/logger`: structured logs + request tracking

- **Pino** writes JSON logs (one object per line). Machines like Loki or Elasticsearch can search them: "all errors for requestId X".
- **`requestIdMiddleware`** reads `x-request-id` from the gateway, or creates a UUID, and echoes it in the response.
- **`AsyncLocalStorage`** (`requestContext`) is the key trick. It keeps the requestId available through every `await` in that request, without passing `req` around. The logger adds it to every line automatically.
- **Redaction:** `password`, `token`, `authorization` header → `[REDACTED]`. Secrets in logs are a common real-world breach.
- **`httpLoggerMiddleware`** writes one line per request (method, url, status, duration). It skips `/health` and `/metrics` to avoid noise.

### `@ecom/errors`: one error format everywhere

```ts
throw new NotFoundError("Product not found"); // anywhere in the code
```

→ the client gets:

```json
{ "error": { "code": "NOT_FOUND", "message": "Product not found", "requestId": "..." } }
```

- **`AppError` subclasses** are _expected_ errors (400, 401, 403, 404, 409, 429...).
- **Anything else is a bug.** It becomes a 500 with message `"Internal server error"`, and the real error is logged but **never sent to the client**, because stack traces and SQL text leak internals to attackers.
- `ZodError` → 400 `VALIDATION_ERROR` with field details. Bad JSON → 400 `INVALID_JSON`.
- The `code` field is for programs (the frontend switches on it), and `message` is for humans.

### `@ecom/http`: the common server toolkit

| Piece                              | Why                                                                                                                                                                                                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createServiceApp()`               | Every service gets the same middleware in the **right order**: request-id → logger → metrics → helmet → JSON parser → health/metrics → routes → 404 → error handler                                                                                                                          |
| `healthRouter`                     | `GET /health` → 200 if all dependencies (DB, Redis...) respond, otherwise 503. Load balancers and Kubernetes use it to stop sending traffic to a broken instance. Each check times out after 2s.                                                                                             |
| `createMetrics`                    | Prometheus `/metrics`: Node defaults (memory, event loop lag) + `http_request_duration_seconds`. Gives **RED** metrics: Rate, Errors, Duration. Uses the route _pattern_ (`/products/:id`), never the raw URL, because raw URLs create one time series per id and blow up Prometheus memory. |
| `createHttpClient`                 | Service-to-service calls with a **timeout** (3s: a slow dependency must not hang us), **retries with exponential backoff + jitter**, retrying **only safe methods** (GET/PUT/DELETE; retrying a POST could create 2 orders), and it **forwards `x-request-id`**.                             |
| `startServer`                      | **Graceful shutdown.** On SIGTERM (sent by Docker or Kubernetes on every deploy) it stops accepting requests, lets in-flight requests finish, closes the DB and broker, then exits. A 10s force-exit timer covers the case where it gets stuck.                                              |
| `helmet()`                         | Security headers (`X-Content-Type-Options`, `Content-Security-Policy`...)                                                                                                                                                                                                                    |
| `express.json({ limit: "100kb" })` | A huge body can't exhaust memory                                                                                                                                                                                                                                                             |

---

## 3. Infrastructure (`infra/docker-compose.yml`)

| Container   | Port  | Used for                                          | UI                     |
| ----------- | ----- | ------------------------------------------------- | ---------------------- |
| Postgres 17 | 5432  | Identity, Inventory, Order, Payment, Notification | —                      |
| MongoDB 8   | 27017 | Catalog                                           | —                      |
| Redis 7     | 6379  | Cart, cache, rate limiting, locks                 | —                      |
| RabbitMQ 4  | 5672  | Events between services                           | http://localhost:15672 |
| Mailpit     | 1025  | Fake SMTP (catches all emails)                    | http://localhost:8025  |
| MinIO       | 9000  | S3-compatible storage for product images          | http://localhost:9001  |

Default login for every container: `ecom` / `ecom_dev_password` (dev only).

- **Database-per-service:** `init.sql` creates `identity_db`, `order_db`, etc. **No service reads another's tables.** If Order needs user data, it asks Identity or listens to events. This keeps services independently deployable. Locally they share one Postgres container to save RAM.
- **Healthchecks** let Docker know when each container is _ready_, not just started.
- **Named volumes** keep data across restarts (`infra:down` keeps data).

---

## 4. Tests (23 passing)

- `config`: valid env is parsed; invalid env lists every bad variable
- `logger`: JSON output, requestId from context (including after `await`), secret redaction
- `errors`: Zod → 400, unknown errors → 500 with the cause kept
- `http`: health 200/503, metrics, request-id reuse, 500 hides secrets, bad JSON, 404, security headers, client retries / no POST retry / 4xx passthrough / timeout / request-id forwarding

---

## Commands

```bash
pnpm install        # install everything
pnpm build          # build all packages (Turbo, cached)
pnpm test           # run all tests
pnpm lint           # ESLint
pnpm typecheck      # TypeScript only
pnpm format         # Prettier
pnpm infra:up       # start Postgres, Mongo, Redis, RabbitMQ, Mailpit, MinIO
pnpm infra:ps       # container health
pnpm infra:down     # stop (data kept)
```
