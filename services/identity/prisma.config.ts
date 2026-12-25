import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Default = local docker-compose database (dev only).
    url:
      process.env.DATABASE_URL ??
      "postgresql://ecom:ecom_dev_password@localhost:5432/identity_db?schema=public",
  },
});
