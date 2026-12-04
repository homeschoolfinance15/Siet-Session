/**
 * The pooled Postgres URL. DATABASE_URL is the normal name (Neon's Vercel integration sets it);
 * the fallbacks cover a store connected with a custom prefix (e.g. STORAGE_DATABASE_URL) or the
 * older Vercel Postgres names. Must match the resolution in scripts/prisma.mjs.
 */
export function resolveDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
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
