import { randomUUID } from "node:crypto";
import { requestContext } from "@ecom/logger";
import type { Prisma } from "../generated/prisma/client.js";
import type { Tx } from "../db.js";

/**
 * Writes an event to the outbox table using the CALLER'S transaction.
 * If the transaction rolls back, the event disappears too, so we never publish
 * an event for a change that didn't happen (and never lose one that did).
 * Event types must exist in docs/EVENTS.md.
 */
export async function addOutboxEvent(
  tx: Tx,
  type: "user.registered",
  data: Prisma.InputJsonObject,
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      id: randomUUID(),
      type,
      payload: data,
      correlationId: requestContext.get()?.requestId ?? null,
    },
  });
}
