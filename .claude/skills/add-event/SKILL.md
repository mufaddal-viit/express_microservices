---
name: add-event
description: Implement an event publisher or consumer from docs/EVENTS.md using the outbox pattern, idempotent consumption, retries and DLQ. Use when wiring any RabbitMQ event between services.
---

# Implement an event publisher / consumer

1. Confirm the event, publisher and consumer exist in `docs/EVENTS.md`. If not, **stop and ask the user**.
2. Define/extend the typed payload in `packages/events` (Zod schema + TS type, with `version`).
3. **Publisher:** write the event to the service's `outbox` table **in the same DB transaction** as the state change. The outbox relay publishes it to exchange `ecommerce.events` with routing key = event type.
4. **Consumer:** queue `<service>.<event>` bound to the routing key, with DLQ `<service>.<event>.dlq`.
   - Validate the envelope + payload with Zod.
   - Skip if `event.id` already exists in `processed_events` (idempotency); insert it in the same transaction as the side effect.
   - Retry with exponential backoff (3 attempts), then send to the DLQ.
   - Log with `correlationId`.
5. Test: publish → consume → assert side effect; publish the same event twice → assert one side effect.
