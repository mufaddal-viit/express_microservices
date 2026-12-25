// Creates (or promotes) the first admin. There is no public "become admin" endpoint, by design.
// Usage: ADMIN_EMAIL=admin@ecom.dev ADMIN_PASSWORD='S3cure!pass' pnpm --filter @ecom/identity seed:admin
import { createDb } from "../src/db.js";
import { hashPassword } from "../src/lib/password.js";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME ?? "Admin";
const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://ecom:ecom_dev_password@localhost:5432/identity_db?schema=public";

if (!email || !password || password.length < 8) {
  process.stderr.write("Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars)\n");
  process.exit(1);
}

const db = createDb(databaseUrl);
const passwordHash = await hashPassword(password);

const user = await db.user.upsert({
  where: { email },
  update: { role: "admin", status: "active" },
  create: { email, name, passwordHash, role: "admin", emailVerifiedAt: new Date() },
});

process.stdout.write(`Admin ready: ${user.email} (${user.id})\n`);
await db.$disconnect();
