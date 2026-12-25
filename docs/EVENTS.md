# Events (RabbitMQ)

> **Locked contract.** Do not add or change events without updating this file first.

- Exchange: `ecommerce.events` (type: `topic`)
- Routing key = event name (e.g. `order.created`)
- Each consumer has its own queue: `<service>.<event>` + a dead-letter queue `<service>.<event>.dlq`

---

## Event Catalog

| Event                | Publisher | Consumers                                           |
| -------------------- | --------- | --------------------------------------------------- |
| `user.registered`    | Identity  | Notification                                        |
| `product.created`    | Catalog   | Inventory, Cart (price cache)                       |
| `product.updated`    | Catalog   | Inventory, Cart (price cache)                       |
| `order.created`      | Order     | Inventory (reserve)                                 |
| `inventory.reserved` | Inventory | Order                                               |
| `inventory.failed`   | Inventory | Order                                               |
| `payment.succeeded`  | Payment   | Order, Notification                                 |
| `payment.failed`     | Payment   | Order, Notification                                 |
| `order.confirmed`    | Order     | Inventory (commit), Cart (clear), Notification      |
| `order.cancelled`    | Order     | Inventory (release), Payment (refund), Notification |
| `order.shipped`      | Order     | Notification                                        |

---

## Event Envelope

Every event uses the same envelope:

```json
{
  "id": "uuid",
  "type": "order.created",
  "version": 1,
  "occurredAt": "2026-12-25T10:00:00.000Z",
  "correlationId": "request-id-from-gateway",
  "source": "order-service",
  "data": {}
}
```

---

## Checkout Saga (choreography)

```
Happy path:
order.created ──▶ Inventory reserves stock ──▶ inventory.reserved
              ──▶ Order requests payment   ──▶ payment.succeeded
              ──▶ order.confirmed ──▶ Inventory commit · Cart clear · Email

Failure paths (compensation):
inventory.failed   ──▶ order.cancelled
payment.failed     ──▶ order.cancelled ──▶ Inventory release
reservation TTL (15 min) expires ──▶ order.cancelled ──▶ Inventory release
user cancels (before shipped)    ──▶ order.cancelled ──▶ Inventory release · Payment refund
```

---

## Rules

1. **Outbox pattern:** publishers write the event to an `outbox` table in the same DB transaction as the change, and a relay then publishes it.
2. **Idempotent consumers:** store processed `event.id` and skip duplicates.
3. **Retries:** exponential backoff (3 attempts), then send to the DLQ.
4. **Versioning:** breaking change → bump `version`; consumers support old and new during migration.
5. **Correlation:** always propagate `correlationId` from the originating HTTP request.
