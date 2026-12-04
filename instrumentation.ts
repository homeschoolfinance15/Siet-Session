export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.DATABASE_URL) {
    const { ensureBootstrap } = await import("./lib/bootstrap");
    await ensureBootstrap();
  }
}
