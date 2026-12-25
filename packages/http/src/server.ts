import type { Server } from "node:http";
import type { Express } from "express";
import type { Logger } from "@ecom/logger";

export interface StartServerOptions {
  app: Express;
  port: number;
  logger: Logger;
  /** Close DB pools, broker connections, consumers… */
  onShutdown?: () => Promise<void>;
  shutdownTimeoutMs?: number;
}

/**
 * Starts the HTTP server with graceful shutdown. On SIGTERM (sent by Docker or Kubernetes
 * before killing a container) we stop accepting new requests, let in-flight
 * requests finish, close connections, then exit. Without this, deploys
 * drop requests and leave half-written work.
 */
export function startServer({
  app,
  port,
  logger,
  onShutdown = async () => {},
  shutdownTimeoutMs = 10_000,
}: StartServerOptions): Server {
  const server = app.listen(port, (err?: Error) => {
    if (err) {
      logger.fatal({ err }, "Server failed to start");
      process.exit(1);
    }
    logger.info({ port }, "Server listening");
  });

  let shuttingDown = false;

  const shutdown = async (reason: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ reason }, "Shutting down gracefully");

    const forceExit = setTimeout(() => {
      logger.error("Shutdown timed out, forcing exit");
      process.exit(1);
    }, shutdownTimeoutMs);
    forceExit.unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeIdleConnections();
      });
      await onShutdown();
      logger.info("Shutdown complete");
      process.exit(exitCode);
    } catch (err) {
      logger.error({ err }, "Error during shutdown");
      process.exit(1);
    }
  };

  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => {
    logger.fatal({ err: reason }, "Unhandled promise rejection");
    void shutdown("unhandledRejection", 1);
  });
  process.on("uncaughtException", (err) => {
    logger.fatal({ err }, "Uncaught exception");
    void shutdown("uncaughtException", 1);
  });

  return server;
}
