---
name: new-service
description: Scaffold a new microservice under services/ following the project's folder structure, shared packages, health/metrics, graceful shutdown, Dockerfile and docker-compose entry. Use when starting any service from the phase plan.
---

# Scaffold a new service

1. Read `CLAUDE.md`, `docs/FOLDER_STRUCTURE.md`, and the service's section in `docs/API_ENDPOINTS.md` + `docs/EVENTS.md`.
2. Create `services/<name>/` with:
   - `package.json` named `@ecom/<name>`, scripts: `dev` (tsx watch), `build`, `start`, `test`, `lint`, `typecheck`
   - `tsconfig.json` extending `../../tsconfig.base.json`
   - `src/config.ts` using `@ecom/config` (Zod env schema, includes PORT, DB URL, RABBITMQ_URL as needed)
   - `src/app.ts`: helmet, cors, json limit, request-id + pino-http from `@ecom/logger`, `/health`, `/metrics`, module routers, 404 + error middleware from `@ecom/errors`. No `listen`.
   - `src/server.ts`: connect DB/broker, listen, graceful shutdown on SIGTERM/SIGINT (stop HTTP, drain consumers, close connections).
   - `src/modules/<feature>/` with routes/controller/service/repository/schema files. Create only stubs for the endpoints in API_ENDPOINTS.md.
   - `prisma/schema.prisma` (Postgres) or Mongo connection (catalog only)
   - `tests/integration/health.test.ts`
   - Multi-stage `Dockerfile` (non-root user, `node:22-alpine`)
   - `.env.example`
3. Add the service and its database to `infra/docker-compose.yml` with a healthcheck.
4. Register the route prefix in the gateway.
5. Run `pnpm install`, `pnpm --filter @ecom/<name> typecheck` and `test`.
6. Summarize what was created in 5 lines max.
