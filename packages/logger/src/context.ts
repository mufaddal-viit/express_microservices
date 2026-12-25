import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestContext {
  requestId: string;
  userId?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/**
 * Per-request context that follows the request through every async call
 * (DB queries, HTTP calls to other services, event publishing) without
 * passing `req` around. Used to stamp logs and outgoing calls with the requestId.
 */
export const requestContext = {
  run<T>(context: RequestContext, fn: () => T): T {
    return storage.run(context, fn);
  },
  get(): RequestContext | undefined {
    return storage.getStore();
  },
};
