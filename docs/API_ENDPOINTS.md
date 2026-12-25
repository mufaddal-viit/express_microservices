# API Endpoints

> **Locked scope.** Do not add, remove, or rename endpoints without updating this file first.

- Base URL (via Gateway): `http://localhost:8080/api/v1`
- Access: **Public** = no auth · **User** = valid JWT · **Guest** = anonymous cart session · **Admin** = role `admin` · **Internal** = service-to-service only (blocked at Gateway) · **Stripe** = signed webhook

---

## Gateway (`:8080`)

| Method | Endpoint    | Description                                                          |
| ------ | ----------- | -------------------------------------------------------------------- |
| GET    | `/health`   | Liveness/readiness                                                   |
| GET    | `/metrics`  | Prometheus metrics                                                   |
| *      | `/api/v1/*` | Proxy to services. Verifies JWT, rate limits, injects `x-request-id` |

---

## Identity Service (auth + users)

| Method | Endpoint                  | Access |
| ------ | ------------------------- | ------ |
| POST   | `/auth/register`          | Public |
| POST   | `/auth/login`             | Public |
| POST   | `/auth/refresh`           | Public |
| POST   | `/auth/logout`            | User   |
| POST   | `/auth/verify-email`      | Public |
| POST   | `/auth/forgot-password`   | Public |
| POST   | `/auth/reset-password`    | Public |
| GET    | `/users/me`               | User   |
| PATCH  | `/users/me`               | User   |
| PATCH  | `/users/me/password`      | User   |
| GET    | `/users/me/addresses`     | User   |
| POST   | `/users/me/addresses`     | User   |
| PATCH  | `/users/me/addresses/:id` | User   |
| DELETE | `/users/me/addresses/:id` | User   |
| GET    | `/admin/users`            | Admin  |
| PATCH  | `/admin/users/:id/role`   | Admin  |
| PATCH  | `/admin/users/:id/status` | Admin  |

---

## Catalog Service (MongoDB)

| Method | Endpoint                                     | Access |
| ------ | -------------------------------------------- | ------ |
| GET    | `/products` (filter, sort, paginate, search) | Public |
| GET    | `/products/:slug`                            | Public |
| POST   | `/products`                                  | Admin  |
| PATCH  | `/products/:id`                              | Admin  |
| DELETE | `/products/:id`                              | Admin  |
| POST   | `/products/:id/images` (S3/MinIO upload)     | Admin  |
| GET    | `/categories` (tree)                         | Public |
| POST   | `/categories`                                | Admin  |
| PATCH  | `/categories/:id`                            | Admin  |
| DELETE | `/categories/:id`                            | Admin  |
| GET    | `/products/:id/reviews`                      | Public |
| POST   | `/products/:id/reviews`                      | User   |

---

## Inventory Service

| Method | Endpoint                           | Access           |
| ------ | ---------------------------------- | ---------------- |
| GET    | `/inventory/:sku`                  | Internal / Admin |
| PATCH  | `/inventory/:sku` (restock/adjust) | Admin            |
| POST   | `/inventory/reserve`               | Internal         |
| POST   | `/inventory/release`               | Internal         |
| POST   | `/inventory/commit`                | Internal         |

---

## Cart Service (Redis)

| Method | Endpoint                                 | Access       |
| ------ | ---------------------------------------- | ------------ |
| GET    | `/cart`                                  | User / Guest |
| POST   | `/cart/items`                            | User / Guest |
| PATCH  | `/cart/items/:sku`                       | User / Guest |
| DELETE | `/cart/items/:sku`                       | User / Guest |
| DELETE | `/cart`                                  | User         |
| POST   | `/cart/merge` (guest → user after login) | User         |
| POST   | `/cart/coupon`                           | User         |

---

## Order Service

| Method | Endpoint                                               | Access |
| ------ | ------------------------------------------------------ | ------ |
| POST   | `/orders/checkout` (requires `Idempotency-Key` header) | User   |
| GET    | `/orders`                                              | User   |
| GET    | `/orders/:id`                                          | User   |
| POST   | `/orders/:id/cancel`                                   | User   |
| GET    | `/admin/orders`                                        | Admin  |
| PATCH  | `/admin/orders/:id/status` (shipped/delivered)         | Admin  |
| GET    | `/admin/coupons`                                       | Admin  |
| POST   | `/admin/coupons`                                       | Admin  |
| PATCH  | `/admin/coupons/:id`                                   | Admin  |
| DELETE | `/admin/coupons/:id`                                   | Admin  |

---

## Payment Service

| Method | Endpoint                                        | Access   |
| ------ | ----------------------------------------------- | -------- |
| POST   | `/payments/intent`                              | Internal |
| POST   | `/payments/webhook` (Stripe signature verified) | Stripe   |
| GET    | `/payments/:orderId`                            | User     |
| POST   | `/admin/payments/:id/refund`                    | Admin    |

---

## Notification Service

No public API. Consumes events and sends emails.

| Method | Endpoint                                           | Access |
| ------ | -------------------------------------------------- | ------ |
| GET    | `/notifications/me` (in-app list) — _stretch goal_ | User   |

---

## Common Conventions

- Every service exposes `GET /health` and `GET /metrics`.
- Error response shape:
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [], "requestId": "..." } }
  ```
- Pagination: cursor-based → `?limit=20&cursor=<opaque>` → `{ "data": [], "nextCursor": "..." }`
