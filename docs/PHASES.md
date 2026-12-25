# Phases

Build in order. A phase is **done** only when its checklist passes. Mark tasks `[x]` as we go.

---

## Phase 0 — Foundation

**Goal:** monorepo + shared packages + local infra running.

- [x] pnpm workspaces, Turborepo, `tsconfig.base.json`, ESLint, Prettier
- [x] `packages/config`: Zod env validation
- [x] `packages/logger`: Pino + request-id middleware
- [x] `packages/errors`: `AppError` classes + error middleware
- [x] `packages/http`: health, metrics, internal HTTP client, graceful shutdown, app factory
- [ ] `infra/docker-compose.yml`: Postgres, MongoDB, Redis, RabbitMQ, Mailpit, MinIO _(written and validated; not yet started, Docker Desktop was off)_

Learning notes: [docs/learn/PHASE_0.md](learn/PHASE_0.md)

**Done when:** `docker compose up` is healthy and `pnpm build` + `pnpm lint` pass.

---

## Phase 1 — Identity + Gateway

**Goal:** users can register, log in, and call protected routes through the gateway.

- [x] Identity service scaffold (Postgres + Prisma)
- [x] Auth endpoints: register, login, refresh (rotation), logout, verify-email, forgot/reset password
- [x] User endpoints: `/users/me`, password, addresses
- [x] Admin user endpoints (role, status)
- [x] `packages/auth`: JWT verify + RBAC middleware
- [x] Gateway: proxy routing, JWT check, rate limiting (Redis), request-id, block `Internal` routes
- [ ] Run identity integration tests + end-to-end smoke test via gateway _(written; need Docker running)_

Learning notes: [docs/learn/PHASE_1.md](learn/PHASE_1.md)

**Done when:** every Identity endpoint in API_ENDPOINTS.md works via the gateway, with integration tests.

---

## Phase 2 — Catalog + Inventory

**Goal:** products are browsable and stock is tracked.

- [ ] Catalog service (MongoDB): products, categories, reviews, image upload (MinIO)
- [ ] Search, filter, sort, cursor pagination; Redis cache for product reads
- [ ] Inventory service (Postgres): stock per SKU, admin adjust
- [ ] Reserve / release / commit with optimistic locking + reservation TTL
- [ ] `packages/events`: RabbitMQ client, envelope, outbox relay, idempotent consumer
- [ ] Events: `product.created`, `product.updated` → Inventory

**Done when:** creating a product creates an inventory record via an event, and two concurrent reserves for the same last item can't both succeed.

---

## Phase 3 — Cart

**Goal:** guests and users can manage a cart.

- [ ] Cart service (Redis): add, update, remove, clear
- [ ] Guest cart + merge on login
- [ ] Price snapshot from Catalog; consume `product.updated`
- [ ] Apply coupon (validated against Order service)

**Done when:** a guest cart merges correctly into the user cart and prices stay in sync.

---

## Phase 4 — Order + Payment (Checkout Saga)

**Goal:** a full checkout with failure handling.

- [ ] Order service: checkout with `Idempotency-Key`, order state machine, user + admin endpoints, coupons
- [ ] Payment service: Stripe PaymentIntent, signed webhook, refunds
- [ ] Saga events: `order.created` → `inventory.reserved/failed` → `payment.succeeded/failed` → `order.confirmed/cancelled`
- [ ] Compensations: release stock, refund, expire unpaid orders after 15 min
- [ ] Retries + DLQ on all consumers

**Done when:** happy path, out-of-stock, payment failure, timeout, and user-cancel scenarios all pass integration tests.

---

## Phase 5 — Notification

**Goal:** users get emails for key events.

- [ ] Notification service consuming `user.registered`, `payment.*`, `order.confirmed/cancelled/shipped`
- [ ] Email templates, Nodemailer → Mailpit
- [ ] Idempotent sends (no duplicate emails)
- [ ] _(Stretch)_ `GET /notifications/me`

**Done when:** each event produces exactly one email in Mailpit.

---

## Phase 6 — Observability

**Goal:** see what's happening across services.

- [ ] OpenTelemetry tracing (HTTP + RabbitMQ) → Jaeger
- [ ] Prometheus metrics (RED: rate, errors, duration) per service
- [ ] Grafana dashboards + basic alerts
- [ ] `correlationId` in every log line and event

**Done when:** one checkout shows as a single trace across all services in Jaeger.

---

## Phase 7 — Hardening + Deploy

**Goal:** production-ready delivery.

- [ ] Test coverage gaps filled (unit + integration with Testcontainers)
- [ ] OpenAPI docs for every service
- [ ] Production Dockerfiles (multi-stage, non-root)
- [ ] GitHub Actions: lint → test → build → push images
- [ ] Kubernetes manifests: Deployments, Services, ConfigMaps, Secrets, probes, HPA
- [ ] Security pass (`/security-review`): Helmet, CORS, input limits, secrets

**Done when:** CI is green and the full system runs on a local Kubernetes cluster (kind/minikube).
