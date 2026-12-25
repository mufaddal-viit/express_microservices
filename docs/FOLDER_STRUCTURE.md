# Folder Structure

## Root (monorepo)

```
express_microservices/
├── .claude/                 # Claude Code settings, skills, agents
├── .github/workflows/       # CI/CD
├── docs/                    # Locked contracts (endpoints, events)
├── infra/                   # docker-compose, k8s, prometheus, grafana
├── packages/                # Shared libraries (@ecom/*)
│   ├── config/              # Zod env validation
│   ├── logger/              # Pino + correlation id
│   ├── errors/              # AppError classes + error middleware
│   ├── events/              # RabbitMQ client, envelope, outbox relay, event types
│   ├── auth/                # JWT verify, RBAC middleware
│   └── http/                # Internal HTTP client, health, metrics
├── services/
│   ├── gateway/
│   ├── identity/
│   ├── catalog/
│   ├── inventory/
│   ├── cart/
│   ├── order/
│   ├── payment/
│   └── notification/
├── CLAUDE.md
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
└── tsconfig.base.json
```

## Inside a service (feature-based modules)

```
services/order/
├── src/
│   ├── modules/
│   │   └── orders/
│   │       ├── orders.routes.ts       # Express router
│   │       ├── orders.controller.ts   # HTTP in/out only
│   │       ├── orders.service.ts      # Business logic
│   │       ├── orders.repository.ts   # DB access only
│   │       └── orders.schema.ts       # Zod request/response schemas
│   ├── events/
│   │   ├── publishers/
│   │   └── consumers/
│   ├── config.ts
│   ├── app.ts                         # Express app (no listen) → testable
│   └── server.ts                      # Bootstrap + graceful shutdown
├── prisma/schema.prisma
├── tests/{unit,integration}/
├── Dockerfile
└── package.json
```

**Flow:** `routes → controller → service → repository`. Only the service layer holds business logic.
