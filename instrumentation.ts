export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { resolveDatabaseUrl } = await import("./lib/db-url");
  if (!resolveDatabaseUrl()) return;
  const { ensureBootstrap } = await import("./lib/bootstrap");
  await ensureBootstrap();
}
