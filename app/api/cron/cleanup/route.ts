import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { safeEqual } from "@/lib/crypto";
import { storage } from "@/lib/storage";

export const maxDuration = 300;

const DAY = 24 * 3600 * 1000;
/** Leftover audio from transcriptions that never finished, when audio isn't being kept. */
const ORPHAN_AUDIO_GRACE_MS = 1 * DAY;
/** Share links stay listed for a while after they expire (useful history), then are removed. */
const SHARE_LINK_KEEP_MS = 90 * DAY;

/**
 * Daily housekeeping, called by Vercel Cron with `Authorization: Bearer $CRON_SECRET`.
 * Every action is recorded in the audit log.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response("Unauthorized", { status: 401 });

  const now = Date.now();
  const settings = await db.appSettings.findUnique({ where: { id: "singleton" } });
  const keepAudio = settings?.keepAudio ?? false;
  const retentionMs = keepAudio ? Math.max(1, settings?.audioRetentionDays ?? 30) * DAY : ORPHAN_AUDIO_GRACE_MS;

  // 1) Audio retention
  const st = storage();
  const audio = await db.session.findMany({
    where: { audioKey: { not: null }, audioUploadedAt: { lt: new Date(now - retentionMs) } },
    select: { id: true, audioKey: true },
    take: 1000,
  });
  let audioDeleted = 0;
  for (const s of audio) {
    try {
      await st.delete(s.audioKey!);
      await db.session.update({ where: { id: s.id }, data: { audioKey: null, audioUploadedAt: null } });
      audioDeleted++;
    } catch (e) {
      console.error("[cron] audio delete failed", s.id, e);
    }
  }

  // 2) Old share links (expired or revoked long ago). Access history stays in the audit log.
  const cutoff = new Date(now - SHARE_LINK_KEEP_MS);
  const links = await db.shareLink.deleteMany({ where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] } });

  // 3) Expired auth/rate-limit rows
  const [sessions, resets, limits] = await Promise.all([
    db.authSession.deleteMany({ where: { expiresAt: { lt: new Date(now) } } }),
    db.passwordResetToken.deleteMany({ where: { expiresAt: { lt: new Date(now - DAY) } } }),
    db.rateLimit.deleteMany({ where: { expiresAt: { lt: new Date(now) } } }),
  ]);

  const result = {
    audioDeleted,
    audioCandidates: audio.length,
    shareLinksDeleted: links.count,
    authSessionsDeleted: sessions.count,
    resetTokensDeleted: resets.count,
    rateLimitRowsDeleted: limits.count,
  };
  await audit({ actorId: null, action: "cron.cleanup", targetType: "System", metadata: result, ip: null });
  return Response.json({ ok: true, ...result });
}
