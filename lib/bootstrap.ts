import "server-only";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

let done: Promise<void> | null = null;

/**
 * First-boot setup: creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD
 * (only if no admin exists yet) and the AppSettings singleton.
 * Idempotent and memoized per server instance.
 */
export function ensureBootstrap(): Promise<void> {
  if (!done) {
    done = run().catch((e) => {
      done = null; // retry next time
      console.error("[bootstrap] failed", e);
    });
  }
  return done;
}

async function run() {
  await db.appSettings.upsert({ where: { id: "singleton" }, create: { id: "singleton" }, update: {} });

  const adminCount = await db.user.count({ where: { role: "ADMIN" } });
  if (adminCount > 0) return;

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn("[bootstrap] No admin exists and ADMIN_EMAIL/ADMIN_PASSWORD are not set.");
    return;
  }
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    await db.user.update({
      where: { id: existing.id },
      data: { role: "ADMIN", status: "APPROVED", approvedAt: new Date() },
    });
  } else {
    await db.user.create({
      data: {
        email,
        name: "Administrator",
        passwordHash: await hashPassword(password),
        role: "ADMIN",
        status: "APPROVED",
        approvedAt: new Date(),
      },
    });
  }
  await db.auditLog.create({
    data: { action: "admin.bootstrap", targetType: "User", metadata: { email } },
  });
  console.info(`[bootstrap] Created first admin ${email}`);
}
