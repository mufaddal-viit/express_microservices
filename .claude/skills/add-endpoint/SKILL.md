---
name: add-endpoint
description: Implement an endpoint listed in docs/API_ENDPOINTS.md end-to-end — Zod schema, route, controller, service, repository, auth/RBAC, OpenAPI entry and integration test. Use whenever building or changing an API endpoint.
---

# Implement an endpoint

1. Confirm the endpoint exists in `docs/API_ENDPOINTS.md` with matching method, path and access. If not, **stop and ask the user**; never invent endpoints.
2. In `src/modules/<feature>/`:
   - `*.schema.ts`: Zod schemas for params, query, body, response
   - `*.routes.ts`: mount with `validate(schema)` and the auth/RBAC middleware matching the Access column (`Internal` → internal-only guard)
   - `*.controller.ts`: parse input, call service, send response. No business logic.
   - `*.service.ts`: business logic; throw `AppError` subclasses
   - `*.repository.ts`: DB queries only
3. If the endpoint changes state that other services care about, publish the event via the outbox (check `docs/EVENTS.md`).
4. Mutating endpoints that can be retried (checkout, payments) must honor `Idempotency-Key`.
5. Add/update the OpenAPI spec for the endpoint.
6. Write integration tests: happy path, validation error (400), unauthorized (401), forbidden (403) when applicable, not found (404).
7. Run typecheck + tests for the service and report results.
