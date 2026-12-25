import { attachUser, type AccessTokenSigner } from "@ecom/auth";
import { createServiceApp } from "@ecom/http";
import type { Logger } from "@ecom/logger";
import type { Db } from "./db.js";
import { createAdminController } from "./modules/admin/admin.controller.js";
import { createAdminRouter } from "./modules/admin/admin.routes.js";
import { createAdminService } from "./modules/admin/admin.service.js";
import { createAuthController } from "./modules/auth/auth.controller.js";
import { createAuthRepository } from "./modules/auth/auth.repository.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createAuthService } from "./modules/auth/auth.service.js";
import { createUsersController } from "./modules/users/users.controller.js";
import { createUsersRepository } from "./modules/users/users.repository.js";
import { createUsersRouter } from "./modules/users/users.routes.js";
import { createUsersService } from "./modules/users/users.service.js";

export interface AppDeps {
  db: Db;
  logger: Logger;
  signAccessToken: AccessTokenSigner;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  logDevTokens: boolean;
}

/**
 * Dependency injection by hand: every piece receives what it needs as arguments
 * (no global imports of `db`). Tests can build the app with a test database.
 * Wiring: repository → service → controller → router.
 */
export function buildApp(deps: AppDeps) {
  const authRepo = createAuthRepository(deps.db);
  const usersRepo = createUsersRepository(deps.db);

  const authService = createAuthService({ ...deps, repo: authRepo });
  const usersService = createUsersService(usersRepo);
  const adminService = createAdminService(usersRepo);

  return createServiceApp({
    service: "identity",
    logger: deps.logger,
    healthChecks: { postgres: () => deps.db.$queryRaw`SELECT 1` },
    routes: (app) => {
      app.use(attachUser()); // req.user from gateway headers
      app.use("/auth", createAuthRouter(createAuthController(authService)));
      app.use("/users", createUsersRouter(createUsersController(usersService)));
      app.use("/admin/users", createAdminRouter(createAdminController(adminService)));
    },
  });
}
