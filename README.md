<div align="center">

# 🛒 E-Commerce Microservices

**A production-grade, backend-only e-commerce platform built with Express.js microservices.**

Event-driven · Database-per-service · Saga-based checkout · Fully observable

![Node](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-8-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-4-FF6600?logo=rabbitmq&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

---

## 📑 Table of Contents

- [Overview](#-overview)
- [Project Status](#-project-status)
- [Architecture](#-architecture)
- [System Design](#-system-design)
  - [Request Flow](#request-flow-through-the-gateway)
  - [Authentication](#authentication--authorization)
  - [Event-Driven Communication](#event-driven-communication)
  - [Checkout Saga](#checkout-saga-choreography)
  - [Transactional Outbox](#transactional-outbox)
  - [Data Ownership](#data-ownership-database-per-service)
- [Tech Stack](#-tech-stack)
- [Services](#-services)
- [API Overview](#-api-overview)
- [Events](#-events)
- [Repository Structure](#-repository-structure)
- [Getting Started](#-getting-started)
- [Scripts](#-scripts)
- [Testing Strategy](#-testing-strategy)
- [Production Patterns](#-production-patterns)
- [Roadmap](#-roadmap)
- [Documentation](#-documentation)
- [License](#-license)

---

## 🎯 Overview

This project is a **learning-focused but production-grade** backend for an online store. It aims to show how real systems are built:

- **8 independent services**, each owning its data and deployable on its own
- **An API gateway** as the single public entry point, handling auth, rate limiting and routing
- **Asynchronous events** over RabbitMQ, with the **outbox pattern** and **idempotent consumers**
- **A distributed checkout** coordinated by a **choreography saga** (no 2-phase commit)
- **Observability**: structured logs, Prometheus metrics, OpenTelemetry tracing
- **Tests at every layer**: unit tests plus real-database integration tests with Testcontainers

> **Scope is locked.** Every endpoint and event is defined up front in [`docs/API_ENDPOINTS.md`](docs/API_ENDPOINTS.md) and [`docs/EVENTS.md`](docs/EVENTS.md). Code follows the contract, not the other way round.

---

## 🚦 Project Status

| Phase | Scope                                          | Status         |
| ----- | ---------------------------------------------- | -------------- |
| 0     | Monorepo foundation, shared packages, infra    | ✅ Done        |
| 1     | Identity service + API Gateway                 | 🟡 In progress |
| 2     | Catalog + Inventory                            | ⏳ Planned     |
| 3     | Cart                                           | ⏳ Planned     |
| 4     | Order + Payment (checkout saga)                | ⏳ Planned     |
| 5     | Notification                                   | ⏳ Planned     |
| 6     | Observability (OpenTelemetry, Jaeger, Grafana) | ⏳ Planned     |
| 7     | Hardening, CI/CD, Kubernetes                   | ⏳ Planned     |

Full checklist: [`docs/PHASES.md`](docs/PHASES.md)

---

## 🏗 Architecture

```mermaid
flowchart LR
    Client([Client / API consumer])

    subgraph Edge
        GW[API Gateway<br/>:8080<br/>auth · rate limit · routing]
    end

    subgraph Services
        ID[Identity<br/>:4001]
        CAT[Catalog]
        INV[Inventory]
        CART[Cart]
        ORD[Order]
        PAY[Payment]
        NOTIF[Notification]
    end

    subgraph Data
        PG_ID[(identity_db)]
        MONGO[(MongoDB)]
        PG_INV[(inventory_db)]
        REDIS[(Redis)]
        PG_ORD[(order_db)]
        PG_PAY[(payment_db)]
        PG_NOT[(notification_db)]
    end

    MQ{{RabbitMQ<br/>ecommerce.events}}
    STRIPE[[Stripe]]
    SMTP[[SMTP / Mailpit]]

    Client -->|HTTPS + JWT| GW
    GW --> ID & CAT & INV & CART & ORD & PAY & NOTIF

    ID --- PG_ID
    CAT --- MONGO
    INV --- PG_INV
    CART --- REDIS
    ORD --- PG_ORD
    PAY --- PG_PAY
    NOTIF --- PG_NOT

    ID & CAT & INV & ORD & PAY -.publish.-> MQ
    MQ -.consume.-> INV & CART & ORD & PAY & NOTIF

    PAY <--> STRIPE
    NOTIF --> SMTP
    GW --- REDIS
```

**Key principles**

| Principle            | What it means here                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------- |
| Single entry point   | Clients only talk to the gateway. Services are never exposed directly.                      |
| Database per service | No service reads another service's database. Data is shared through APIs or events.         |
| Async by default     | State changes are broadcast as events. Sync HTTP is only used when an answer is needed now. |
| Stateless services   | Any instance can serve any request, so services scale horizontally.                         |
| Contract first       | Endpoints and events are defined in docs before any code is written.                        |

---

## 🧠 System Design

### Request flow through the gateway

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as Gateway
    participant R as Redis
    participant S as Service

    C->>G: GET /api/v1/users/me<br/>Authorization: Bearer <JWT>
    G->>G: Assign x-request-id
    G->>R: Rate-limit check (per IP)
    R-->>G: OK (or 429)
    G->>G: Strip spoofed x-user-* headers
    G->>G: Verify JWT (RS256, public key)
    G->>S: Proxy + x-user-id, x-user-role, x-request-id
    S->>S: Zod validation → controller → service → repository
    S-->>G: 200 JSON
    G-->>C: 200 JSON (+ x-request-id)
```

If a service is down, the gateway returns `503`. If it times out, `504`. Internal-only routes (such as `POST /inventory/reserve`) return `404` from the outside.

### Authentication & authorization

```mermaid
flowchart LR
    subgraph Identity
        PK[🔐 Private key] --> SIGN[Sign access token<br/>RS256 · 15 min]
        RT[Refresh token<br/>opaque · 30 days<br/>stored as SHA-256 hash]
    end
    subgraph Gateway
        PUB[🔓 Public key] --> VERIFY[Verify signature]
    end
    SIGN -->|JWT| VERIFY
    VERIFY -->|x-user-id / x-user-role| SVC[Downstream services<br/>requireAuth · requireRole]
```

- **Asymmetric keys (RS256):** only Identity can create tokens. Every other component can only verify them.
- **Short-lived access tokens + rotating refresh tokens:** each refresh issues a new token. Reusing an old one revokes the **whole token family**, which catches stolen tokens.
- **Passwords** are hashed with **argon2id**.
- **The same error** for "unknown email" and "wrong password" stops attackers from finding out which emails exist.
- **Role-based access:** `customer` and `admin`, enforced with `requireRole()` middleware.

### Event-driven communication

All events go to one **topic exchange**, `ecommerce.events`. Each consumer binds its own queue to the routing keys it cares about.

```json
{
  "id": "0193f1c2-…",
  "type": "order.created",
  "version": 1,
  "occurredAt": "2026-12-26T10:00:00.000Z",
  "correlationId": "req-abc123",
  "source": "order",
  "data": { "orderId": "…", "items": [] }
}
```

| Guarantee         | How                                                                                       |
| ----------------- | ----------------------------------------------------------------------------------------- |
| No lost events    | Transactional outbox: the event is written in the same DB transaction as the state change |
| No double effects | Idempotent consumers: the event `id` is recorded as processed                             |
| Poison messages   | 3 retries with backoff, then a dead-letter queue (DLQ)                                    |
| Traceability      | `correlationId` flows from the HTTP request through every event                           |
| Evolvability      | A `version` field on every event                                                          |

### Checkout saga (choreography)

No central coordinator: each service reacts to events and emits its own.

```mermaid
sequenceDiagram
    autonumber
    participant O as Order
    participant I as Inventory
    participant P as Payment
    participant C as Cart
    participant N as Notification

    O->>O: POST /orders/checkout (Idempotency-Key)
    O-)I: order.created
    alt stock available
        I-)O: inventory.reserved
        O->>P: create payment intent (internal)
        alt payment ok
            P-)O: payment.succeeded
            O-)I: order.confirmed → commit stock
            O-)C: order.confirmed → clear cart
            O-)N: order.confirmed → email
        else payment fails
            P-)O: payment.failed
            O-)I: order.cancelled → release stock
            O-)N: order.cancelled → email
        end
    else out of stock
        I-)O: inventory.failed
        O->>O: mark order cancelled
    end
```

Compensating actions (releasing stock, refunding) replace distributed transactions.

### Transactional outbox

```mermaid
flowchart LR
    API[Service handler] -->|single DB transaction| TX[(users + outbox_events)]
    TX --> RELAY[Outbox relay<br/>polls unpublished rows]
    RELAY -->|publish| MQ{{RabbitMQ}}
    RELAY -->|mark published_at| TX
```

This solves the **dual-write problem**: a service can't atomically write to its database _and_ a message broker. Instead, both the state change and the event are written to the database together, and a relay publishes the event later.

### Data ownership (database per service)

| Service      | Store      | Why this store                                        |
| ------------ | ---------- | ----------------------------------------------------- |
| Identity     | PostgreSQL | Relational, strong consistency for users and tokens   |
| Catalog      | MongoDB    | Flexible product attributes, read-heavy               |
| Inventory    | PostgreSQL | Row-level locking so concurrent buyers can't oversell |
| Cart         | Redis      | Fast, short-lived data with TTL                       |
| Order        | PostgreSQL | Transactional order state machine                     |
| Payment      | PostgreSQL | Auditable financial records                           |
| Notification | PostgreSQL | Delivery log and deduplication                        |

---

## 🧰 Tech Stack

| Layer              | Technology                                                            |
| ------------------ | --------------------------------------------------------------------- |
| Runtime & language | Node.js 22, TypeScript (strict, ESM)                                  |
| Web framework      | Express 5                                                             |
| Monorepo           | pnpm workspaces + Turborepo                                           |
| Validation         | Zod                                                                   |
| Databases          | PostgreSQL 17 (Prisma ORM), MongoDB 8                                 |
| Cache / sessions   | Redis 7 (ioredis)                                                     |
| Messaging          | RabbitMQ 4 (topic exchange, DLQ)                                      |
| Auth               | JWT RS256 (`jose`), argon2id (`@node-rs/argon2`)                      |
| Gateway            | http-proxy-middleware, express-rate-limit + Redis store, helmet, cors |
| Payments           | Stripe (test mode)                                                    |
| Email              | Nodemailer + Mailpit (dev SMTP)                                       |
| Object storage     | MinIO (S3-compatible)                                                 |
| Logging            | Pino + pino-http (JSON, request-scoped context)                       |
| Metrics            | prom-client → Prometheus → Grafana                                    |
| Tracing            | OpenTelemetry → Jaeger                                                |
| Testing            | Vitest, Supertest, Testcontainers                                     |
| Code quality       | ESLint (flat config), Prettier                                        |
| Containers         | Docker Compose → Kubernetes                                           |
| CI/CD              | GitHub Actions                                                        |

---

## 🧩 Services

| Service          | Port | Responsibility                                                                         | Status   |
| ---------------- | ---- | -------------------------------------------------------------------------------------- | -------- |
| **gateway**      | 8080 | Routing, JWT verification, rate limiting, CORS, request IDs                            | ✅ Built |
| **identity**     | 4001 | Register, login, tokens, email verification, profile, addresses, admin user management | ✅ Built |
| **catalog**      | —    | Products, categories, reviews, images                                                  | ⏳       |
| **inventory**    | —    | Stock levels, reserve / release / commit                                               | ⏳       |
| **cart**         | —    | Guest and user carts, merge, coupons                                                   | ⏳       |
| **order**        | —    | Checkout, order lifecycle, saga coordination                                           | ⏳       |
| **payment**      | —    | Stripe payment intents, webhooks, refunds                                              | ⏳       |
| **notification** | —    | Transactional emails driven by events                                                  | ⏳       |

Each service follows the same internal layout:

```
routes → controller → service → repository
  │          │            │           │
  │          │            │           └─ data access only (Prisma / Mongo / Redis)
  │          │            └─ business rules
  │          └─ HTTP in / out, no logic
  └─ Zod validation + auth middleware
```

---

## 🔌 API Overview

All public endpoints are served through the gateway under **`/api/v1`**.

<details>
<summary><b>Identity</b>: auth, profile, addresses, admin</summary>

| Method | Path                      | Auth     |
| ------ | ------------------------- | -------- |
| POST   | `/auth/register`          | —        |
| POST   | `/auth/login`             | —        |
| POST   | `/auth/refresh`           | —        |
| POST   | `/auth/logout`            | —        |
| POST   | `/auth/verify-email`      | —        |
| POST   | `/auth/forgot-password`   | —        |
| POST   | `/auth/reset-password`    | —        |
| GET    | `/users/me`               | customer |
| PATCH  | `/users/me`               | customer |
| PATCH  | `/users/me/password`      | customer |
| GET    | `/users/me/addresses`     | customer |
| POST   | `/users/me/addresses`     | customer |
| PATCH  | `/users/me/addresses/:id` | customer |
| DELETE | `/users/me/addresses/:id` | customer |
| GET    | `/admin/users`            | admin    |
| PATCH  | `/admin/users/:id/role`   | admin    |
| PATCH  | `/admin/users/:id/status` | admin    |

</details>

<details>
<summary><b>Catalog · Inventory · Cart · Order · Payment · Notification</b></summary>

See the full, authoritative list in [`docs/API_ENDPOINTS.md`](docs/API_ENDPOINTS.md).

</details>

**Error format** (the same for every service):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "email", "message": "Invalid email" }],
    "requestId": "req-abc123"
  }
}
```

**Pagination** is cursor-based: `?limit=20&cursor=<opaque>` returns `{ data, nextCursor }`.

---

## 📨 Events

| Event                | Producer  | Consumers                        |
| -------------------- | --------- | -------------------------------- |
| `user.registered`    | Identity  | Notification                     |
| `product.created`    | Catalog   | Inventory, Cart                  |
| `product.updated`    | Catalog   | Inventory, Cart                  |
| `order.created`      | Order     | Inventory                        |
| `inventory.reserved` | Inventory | Order                            |
| `inventory.failed`   | Inventory | Order                            |
| `payment.succeeded`  | Payment   | Order, Notification              |
| `payment.failed`     | Payment   | Order, Notification              |
| `order.confirmed`    | Order     | Inventory, Cart, Notification    |
| `order.cancelled`    | Order     | Inventory, Payment, Notification |
| `order.shipped`      | Order     | Notification                     |

Details: [`docs/EVENTS.md`](docs/EVENTS.md)

---

## 📁 Repository Structure

```
.
├── packages/                 # Shared libraries (linked via workspace:*)
│   ├── config/               # Zod-validated environment config
│   ├── logger/               # Pino logger + request-id / async context
│   ├── errors/               # AppError hierarchy + error-handler middleware
│   ├── http/                 # App factory, health, metrics, HTTP client, graceful shutdown
│   └── auth/                 # JWT sign/verify, requireAuth / requireRole
├── services/
│   ├── gateway/              # Public entry point
│   └── identity/             # Users & authentication
│       ├── prisma/           # Schema + migrations
│       ├── src/
│       │   ├── modules/      # auth / users / admin (routes→controller→service→repo)
│       │   ├── outbox/       # Transactional outbox writer
│       │   ├── app.ts        # Builds the Express app (no listen)
│       │   └── server.ts     # Bootstraps + graceful shutdown
│       └── test/             # unit/ + integration/ (Testcontainers)
├── infra/
│   ├── docker-compose.yml    # Postgres, Mongo, Redis, RabbitMQ, Mailpit, MinIO
│   └── postgres/init.sql     # One database per service
├── scripts/                  # Dev tooling (JWT key generation)
├── docs/                     # Locked contracts, phases, learning notes
├── turbo.json                # Task pipeline
└── pnpm-workspace.yaml
```

Full rationale: [`docs/FOLDER_STRUCTURE.md`](docs/FOLDER_STRUCTURE.md)

---

## 🚀 Getting Started

### Prerequisites

- **Node.js 22+** (`nvm use` reads `.nvmrc`)
- **pnpm 11** (`corepack enable`)
- **Docker Desktop** (for infrastructure and integration tests)

### Setup

```bash
# 1. Clone & install
git clone https://github.com/mufaddal-viit/express_microservices.git
cd express_microservices
pnpm install

# 2. Generate the dev JWT key pair (written to infra/keys/, gitignored)
pnpm keys:generate

# 3. Start infrastructure
pnpm infra:up
pnpm infra:ps          # wait until everything is "healthy"

# 4. Apply database migrations
pnpm --filter @ecom/identity db:deploy

# 5. Run all services
pnpm dev
```

### Try it

```bash
# Register
curl -X POST http://localhost:8080/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"jane@example.com","password":"S3cure-Passw0rd!","name":"Jane"}'

# Login → returns accessToken + refreshToken
curl -X POST http://localhost:8080/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"jane@example.com","password":"S3cure-Passw0rd!"}'

# Authenticated request
curl http://localhost:8080/api/v1/users/me \
  -H "Authorization: Bearer <accessToken>"
```

### Local dashboards

| Tool                | URL                    |
| ------------------- | ---------------------- |
| API Gateway         | http://localhost:8080  |
| RabbitMQ management | http://localhost:15672 |
| Mailpit (emails)    | http://localhost:8025  |
| MinIO console       | http://localhost:9001  |

> Every service works with sensible **development defaults**, so no `.env` is needed locally. In production, every required variable must be set or the service refuses to start.

---

## 📜 Scripts

| Command                                          | Description                         |
| ------------------------------------------------ | ----------------------------------- |
| `pnpm dev`                                       | Run all services in watch mode      |
| `pnpm build`                                     | Build all packages and services     |
| `pnpm test`                                      | Run unit tests                      |
| `pnpm lint`                                      | Lint the monorepo                   |
| `pnpm typecheck`                                 | Type-check everything               |
| `pnpm format` / `pnpm format:check`              | Prettier                            |
| `pnpm infra:up` / `infra:down` / `infra:ps`      | Manage Docker infrastructure        |
| `pnpm keys:generate`                             | Create the dev RS256 key pair       |
| `pnpm --filter @ecom/<service> dev`              | Run one service                     |
| `pnpm --filter @ecom/<service> test:integration` | Integration tests (Docker required) |

---

## 🧪 Testing Strategy

| Level       | Tooling                    | What it covers                                                  |
| ----------- | -------------------------- | --------------------------------------------------------------- |
| Unit        | Vitest                     | Pure logic: tokens, schemas, JWT, middleware, error mapping     |
| HTTP        | Vitest + Supertest         | Gateway routing, auth and rate limiting against a fake upstream |
| Integration | Supertest + Testcontainers | Every endpoint against a **real PostgreSQL** started in Docker  |
| Contract    | `contract-reviewer` agent  | Code checked against the locked API and event docs              |

```bash
pnpm test                                        # fast unit tests
pnpm --filter @ecom/identity test:integration    # real database
```

---

## 🛡 Production Patterns

| Pattern                                  | Where                    | Why                                                         |
| ---------------------------------------- | ------------------------ | ----------------------------------------------------------- |
| API Gateway                              | `services/gateway`       | One place for auth, rate limits and routing                 |
| Database per service                     | All services             | Loose coupling, independent scaling and schema changes      |
| Transactional outbox                     | Identity → all producers | Events are never lost                                       |
| Idempotent consumers                     | All consumers            | At-least-once delivery without double effects               |
| Choreography saga                        | Checkout                 | Distributed consistency without 2PC                         |
| Idempotency keys                         | `POST /orders/checkout`  | Safe client retries, no duplicate orders                    |
| Refresh-token rotation + reuse detection | Identity                 | Detects and contains stolen tokens                          |
| Header-spoofing protection               | Gateway                  | Clients can't claim to be admin                             |
| Rate limiting (Redis-backed)             | Gateway                  | Shared limits across instances; fails open if Redis is down |
| Request ID propagation                   | `@ecom/logger`           | Follow one request across every service's logs              |
| Graceful shutdown                        | `@ecom/http`             | Finish in-flight requests before exiting                    |
| Health checks + metrics                  | Every service            | `/health` for orchestrators, `/metrics` for Prometheus      |
| Fail-fast config                         | `@ecom/config`           | Bad configuration crashes on startup, not at 3 a.m.         |
| Centralized error handling               | `@ecom/errors`           | Consistent error shape; internals never leak                |
| Timeouts, retries, backoff               | `@ecom/http` client      | Resilient service-to-service calls                          |

---

## 🗺 Roadmap

- [x] **Phase 0**: monorepo, shared packages, Docker infrastructure
- [ ] **Phase 1**: Identity + Gateway _(code complete; integration verification pending)_
- [ ] **Phase 2**: Catalog (MongoDB) + Inventory (concurrency-safe reservations)
- [ ] **Phase 3**: Cart (Redis, guest merge, price sync)
- [ ] **Phase 4**: Order + Payment (Stripe, checkout saga)
- [ ] **Phase 5**: Notification (event-driven emails)
- [ ] **Phase 6**: Observability (OpenTelemetry, Jaeger, Prometheus, Grafana)
- [ ] **Phase 7**: Hardening, GitHub Actions CI, Kubernetes deployment

---

## 📚 Documentation

| Document                                               | Purpose                              |
| ------------------------------------------------------ | ------------------------------------ |
| [`docs/API_ENDPOINTS.md`](docs/API_ENDPOINTS.md)       | Every endpoint (locked contract)     |
| [`docs/EVENTS.md`](docs/EVENTS.md)                     | Every event, envelope and saga rules |
| [`docs/FOLDER_STRUCTURE.md`](docs/FOLDER_STRUCTURE.md) | Where code goes, and why             |
| [`docs/PHASES.md`](docs/PHASES.md)                     | Build plan with "done when" criteria |
| [`docs/learn/`](docs/learn/)                           | Phase-by-phase learning notes        |

---

## 📄 License

Released under the [MIT License](LICENSE).

<div align="center">

Built to learn how real production backends work. ⭐ Star the repo if it helps you too.

</div>
