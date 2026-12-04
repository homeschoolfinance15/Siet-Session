"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { findSessionForUser, sessionScope } from "@/lib/authz";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { getAppUrl } from "@/lib/request";
import { enforceRateLimit, RateLimitError } from "@/lib/rateLimit";
import { SHARE_DAY_OPTIONS, SHARE_DEFAULT_DAYS } from "@/lib/share/links";

const daysSchema = z.coerce
  .number()
  .int()
  .refine((d) => (SHARE_DAY_OPTIONS as readonly number[]).includes(d), "Choose a valid expiry");

export type CreateShareResult = { ok: true; url: string; expiresAt: string } | { ok: false; error: string };

/** Creates an expiring, revocable link to a signed note PDF. The raw token is only ever returned here. */
export async function createShareLinkAction(sessionId: string, days: number = SHARE_DEFAULT_DAYS): Promise<CreateShareResult> {
  const user = await requireApproved();
  const d = daysSchema.safeParse(days);
  if (!d.success) return { ok: false, error: "Choose a valid expiry." };
  const s = await findSessionForUser(user, sessionId);
  if (!s) return { ok: false, error: "Session not found." };
  if (s.status !== "SIGNED" || !s.pdfKey) return { ok: false, error: "Only signed notes can be shared." };
  if (s.supersededAt) return { ok: false, error: "This version was amended. Share the newest version instead." };
  try {
    await enforceRateLimit(`share:create:${user.id}`, 40, 3600);
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: e.message };
    throw e;
  }
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + d.data * 24 * 3600 * 1000);
  const link = await db.shareLink.create({
    data: { sessionId: s.id, tokenHash: sha256Hex(token), createdById: user.id, expiresAt },
  });
  await audit({
    actorId: user.id,
    action: "share.create",
    targetType: "ShareLink",
    targetId: link.id,
    metadata: { sessionId: s.id, childId: s.childId, days: d.data },
  });
  revalidatePath(`/sessions/${s.id}`);
  return { ok: true, url: `${getAppUrl()}/s/${token}`, expiresAt: expiresAt.toISOString() };
}

export async function revokeShareLinkAction(linkId: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireApproved();
  const link = await db.shareLink.findFirst({ where: { id: linkId, session: sessionScope(user) } });
  if (!link) return { ok: false, error: "Link not found." };
  if (!link.revokedAt) {
    await db.shareLink.update({ where: { id: link.id }, data: { revokedAt: new Date() } });
    await audit({ actorId: user.id, action: "share.revoke", targetType: "ShareLink", targetId: link.id, metadata: { sessionId: link.sessionId } });
  }
  revalidatePath(`/sessions/${link.sessionId}`);
  return { ok: true };
}

/** Records that the PDF was handed to the device's share sheet (Web Share API). */
export async function logNativeShareAction(sessionId: string): Promise<void> {
  const user = await requireApproved();
  const s = await findSessionForUser(user, sessionId);
  if (!s || s.status !== "SIGNED") return;
  await audit({ actorId: user.id, action: "share.native", targetType: "Session", targetId: s.id, metadata: { childId: s.childId } });
}
