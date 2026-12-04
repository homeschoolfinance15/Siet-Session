/**
 * The Postgres URL the app uses at runtime, preferring a pooled connection.
 * - Neon (Vercel integration): DATABASE_URL is already pooled.
 * - Prisma Postgres (Vercel integration): DATABASE_URL is direct, DATABASE_URL_POOLED is pooled.
 * - Custom prefixes (e.g. STORAGE_DATABASE_URL) and the older Vercel Postgres names also work.
 * prisma+postgres:// (Accelerate) URLs are skipped: they need the Accelerate client extension.
 * Must match the resolution in scripts/prisma.mjs.
 */
export function resolveDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const ok = (v: string | undefined): v is string => !!v?.trim() && /^postgres(ql)?:\/\//.test(v.trim());
  const named = [env.DATABASE_URL_POOLED, env.DATABASE_URL, env.POSTGRES_PRISMA_URL, env.POSTGRES_URL].find(ok);
  if (named) return named;
  for (const suffix of ["_DATABASE_URL_POOLED", "_DATABASE_URL", "_POSTGRES_PRISMA_URL"]) {
    const key = Object.keys(env)
      .filter((k) => k.endsWith(suffix) && ok(env[k]))
      .sort()[0];
    if (key) return env[key];
  }
  return undefined;
}
