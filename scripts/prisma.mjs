#!/usr/bin/env node
/**
 * Runs the Prisma CLI after making sure the database env vars it needs are present.
 *
 * The schema reads DATABASE_URL (pooled, runtime) and DATABASE_URL_UNPOOLED (direct, migrations).
 * Vercel's Neon integration sets those names by default, but a store connected with a custom
 * prefix (e.g. STORAGE_DATABASE_URL), Prisma Postgres (DATABASE_URL + DATABASE_URL_POOLED) or the older
 * Vercel Postgres names (POSTGRES_URL, POSTGRES_URL_NON_POOLING) would otherwise fail with P1012 "Environment variable not found".
 *
 * - `prisma generate` never connects, so a placeholder URL is used when no database is configured
 *   (lets `npm install` succeed before a database is connected).
 * - Any other command (e.g. `migrate deploy`) fails with a clear message if no database is set.
 *
 * Usage: node scripts/prisma.mjs <prisma args...>
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

try {
  process.loadEnvFile(".env"); // local dev; never overrides variables that are already set
} catch {}

const env = process.env;
const isPg = (v) => typeof v === "string" && /^postgres(ql)?:\/\//.test(v.trim()); // skips prisma+postgres:// (Accelerate)
const first = (...names) => names.map((n) => env[n]).find(isPg);
/** Values of variables whose name ends with the suffix (custom integration prefixes). */
const bySuffix = (suffix) =>
  Object.keys(env)
    .filter((k) => k.endsWith(suffix) && isPg(env[k]))
    .sort()
    .map((k) => env[k]);

// Runtime URL (pooled preferred). Prisma Postgres names its pooled URL DATABASE_URL_POOLED.
const pooled =
  first("DATABASE_URL_POOLED", "DATABASE_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL") ??
  bySuffix("_DATABASE_URL_POOLED")[0] ??
  bySuffix("_DATABASE_URL")[0] ??
  bySuffix("_POSTGRES_PRISMA_URL")[0];
// Migration URL (direct preferred). With Prisma Postgres, plain DATABASE_URL is the direct one.
const direct =
  first("DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING") ??
  bySuffix("_DATABASE_URL_UNPOOLED")[0] ??
  bySuffix("_POSTGRES_URL_NON_POOLING")[0] ??
  first("DATABASE_URL") ??
  bySuffix("_DATABASE_URL")[0] ??
  pooled; // a direct URL is preferable for migrations, but the pooled one works for most setups

const args = process.argv.slice(2);
const isGenerate = args[0] === "generate";

if (pooled) {
  env.DATABASE_URL = pooled;
  env.DATABASE_URL_UNPOOLED = direct;
} else if (isGenerate) {
  const placeholder = "postgresql://placeholder:placeholder@localhost:5432/placeholder";
  env.DATABASE_URL = placeholder;
  env.DATABASE_URL_UNPOOLED = placeholder;
} else {
  const where = env.VERCEL_ENV ? ` for the "${env.VERCEL_ENV}" environment` : "";
  console.error(
    `\n✖ No database is configured${where}.\n` +
      "  Set DATABASE_URL (and ideally DATABASE_URL_UNPOOLED).\n" +
      "  On Vercel: Project → Storage → connect a Neon Postgres database to this environment\n" +
      "  (Production and Preview each need their own — see README, \"Deploy to Vercel\").\n",
  );
  process.exit(1);
}

const prismaBin = createRequire(import.meta.url).resolve("prisma/build/index.js");
const r = spawnSync(process.execPath, [prismaBin, ...args], { stdio: "inherit", env });
process.exit(r.status ?? 1);
