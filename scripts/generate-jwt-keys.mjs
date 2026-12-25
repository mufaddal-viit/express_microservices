// Generates the RS256 key pair used to sign (identity) and verify (gateway) access tokens.
// Usage: pnpm keys:generate   → infra/keys/jwt-private.pem, infra/keys/jwt-public.pem
// The keys folder is gitignored. In production, keys come from a secret manager.
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "infra", "keys");
const privatePath = join(dir, "jwt-private.pem");
const publicPath = join(dir, "jwt-public.pem");

if (existsSync(privatePath) && !process.argv.includes("--force")) {
  process.stdout.write(`Keys already exist in ${dir} (use --force to replace)\n`);
  process.exit(0);
}

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
mkdirSync(dir, { recursive: true });
writeFileSync(privatePath, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
writeFileSync(publicPath, publicKey.export({ type: "spki", format: "pem" }));
process.stdout.write(`Generated ${privatePath} and ${publicPath}\n`);
