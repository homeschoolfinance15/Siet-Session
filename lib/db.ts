import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * The pooled Postgres URL. DATABASE_URL is the normal name (Neon's Vercel integration sets it);
 * the fallbacks cover a store connected with a custom prefix (e.g. STORAGE_DATABASE_URL) or the
 * older Vercel Postgres names. Must match the resolution in scripts/prisma.mjs.
 */
function resolveDatabaseUrl(): string | undefined {
  const env = process.env;
  const named = [env.DATABASE_URL, env.POSTGRES_PRISMA_URL, env.POSTGRES_URL].find((v) => v?.trim());
  if (named) return named;
  for (const suffix of ["_DATABASE_URL", "_POSTGRES_PRISMA_URL"]) {
    const key = Object.keys(env)
      .filter((k) => k.endsWith(suffix) && env[k]?.trim())
      .sort()[0];
    if (key) return env[key];
  }
  return undefined;
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasourceUrl: resolveDatabaseUrl(),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
