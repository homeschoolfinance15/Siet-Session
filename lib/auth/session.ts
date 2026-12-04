import "server-only";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { getClientIp, getUserAgent } from "@/lib/request";

export const SESSION_COOKIE = "seit_session";
const SESSION_DAYS = 30;
const RENEW_WHEN_DAYS_LEFT = 15;
const DAY = 24 * 60 * 60 * 1000;

const isProd = process.env.NODE_ENV === "production";

async function setSessionCookie(token: string, expires: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function createSession(userId: string) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
  await db.authSession.create({
    data: {
      id: sha256Hex(token),
      userId,
      expiresAt,
      ip: await getClientIp(),
      userAgent: await getUserAgent(),
    },
  });
  await setSessionCookie(token, expiresAt);
}

/** Validates the session cookie. Returns the session + user or null. */
export async function validateSessionToken(token: string) {
  const id = sha256Hex(token);
  const session = await db.authSession.findUnique({ where: { id }, include: { user: true } });
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await db.authSession.delete({ where: { id } }).catch(() => {});
    return null;
  }
  // Disabled / rejected accounts lose access immediately.
  if (session.user.status === "DISABLED" || session.user.status === "REJECTED") {
    await db.authSession.deleteMany({ where: { userId: session.userId } }).catch(() => {});
    return null;
  }
  if (session.expiresAt.getTime() - now < RENEW_WHEN_DAYS_LEFT * DAY) {
    const expiresAt = new Date(now + SESSION_DAYS * DAY);
    await db.authSession.update({ where: { id }, data: { expiresAt, lastSeenAt: new Date() } });
    session.expiresAt = expiresAt;
    // Cookie refresh is only possible in actions/route handlers; ignore elsewhere.
    try {
      await setSessionCookie(token, expiresAt);
    } catch {}
  }
  return session;
}

export async function readSessionCookie(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export async function destroyCurrentSession() {
  const token = await readSessionCookie();
  if (token) await db.authSession.deleteMany({ where: { id: sha256Hex(token) } });
  (await cookies()).delete(SESSION_COOKIE);
}

export async function destroyAllSessionsForUser(userId: string) {
  await db.authSession.deleteMany({ where: { userId } });
}
