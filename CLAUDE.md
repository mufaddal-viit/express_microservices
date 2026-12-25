# E-Commerce Microservices (Learning Project, Production-Grade)

Backend-only e-commerce platform built with Express microservices. Goal: learn real production patterns.

## Source of truth (LOCKED — read before coding)

- [docs/API_ENDPOINTS.md](docs/API_ENDPOINTS.md): the only endpoints we build
- [docs/EVENTS.md](docs/EVENTS.md): the only events we publish/consume
- [docs/FOLDER_STRUCTURE.md](docs/FOLDER_STRUCTURE.md): where code goes

Never add or change endpoints/events without updating these docs first and getting the user's approval.

## Stack

Node 22 + TypeScript (strict) · Express 5 · pnpm workspaces + Turborepo · PostgreSQL + Prisma (one DB per service) · MongoDB for Catalog · Redis · RabbitMQ · Zod · Pino · OpenTelemetry + Jaeger · Prometheus + Grafana · Stripe (test) · Nodemailer + Mailpit · Vitest + Supertest + Testcontainers · Docker Compose → Kubernetes · GitHub Actions

## Services

gateway · identity · catalog · inventory · cart · order · payment · notification

## Conventions

- Layering: `routes → controller → service → repository`. Business logic only in services.
- Validate every request with Zod schemas in `*.schema.ts`.
- Throw `AppError` subclasses from `@ecom/errors`; never `res.status(500)` manually.
- Log with `@ecom/logger` (never `console.log`); always include `requestId`.
- Config only via `@ecom/config` (Zod-validated env). No hardcoded secrets.
- Events: use the outbox pattern + idempotent consumers (see EVENTS.md).
- `app.ts` exports the app without calling listen; `server.ts` bootstraps and handles graceful shutdown.
- Every service has `/health` and `/metrics`.
- Every endpoint needs an integration test (Supertest + Testcontainers).

## Commands

- `pnpm install`: install everything
- `pnpm keys:generate`: create the dev JWT key pair (infra/keys, gitignored)
- `pnpm dev`: run all services (turbo)
- `pnpm --filter @ecom/<service> dev`: run one service
- `pnpm test` / `pnpm lint` / `pnpm build` / `pnpm typecheck`
- `pnpm --filter @ecom/<service> test:integration`: integration tests (need Docker)
- `docker compose -f infra/docker-compose.yml up -d`: start infra

## AI workflow (Superpowers — mandatory)

The `superpowers` plugin is enabled. Always check for a matching superpowers skill before acting, and follow this flow for every phase/feature:

1. `superpowers:brainstorming`: clarify design before writing code (keep within the locked docs)
2. `superpowers:writing-plans`: bite-sized tasks with exact file paths + verification steps; save to `docs/plans/`
3. `superpowers:using-git-worktrees`: isolated branch per phase/feature
4. `superpowers:subagent-driven-development` (or `executing-plans`): implement task by task
5. `superpowers:test-driven-development`: RED → GREEN → REFACTOR for every endpoint/event
6. `superpowers:systematic-debugging`: for any bug or failing test, find the root cause and never patch blindly
7. `superpowers:verification-before-completion`: run tests/typecheck before claiming done
8. `superpowers:requesting-code-review` + the `contract-reviewer` agent: at each milestone
9. `superpowers:finishing-a-development-branch`: merge/PR + cleanup

Project skills (`/new-service`, `/add-endpoint`, `/add-event`) define _what_ to build to our conventions. Superpowers defines _how_ to work. Use both.

## Teaching mode

The user is learning. When implementing, briefly explain _why_ a production pattern is used (1–2 lines), keep answers short, and build phase by phase.

## Phases

See [docs/PHASES.md](docs/PHASES.md). Work one phase at a time, tick checkboxes as tasks finish, and don't start the next phase until the current "Done when" passes.
