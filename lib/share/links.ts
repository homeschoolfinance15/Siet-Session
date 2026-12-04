import "server-only";
import { db } from "@/lib/db";
import { sha256Hex } from "@/lib/crypto";

export const SHARE_DEFAULT_DAYS = 7;
export const SHARE_DAY_OPTIONS = [1, 3, 7, 14, 30] as const;

export type ShareLinkState = "active" | "expired" | "revoked";

export function shareLinkState(l: { expiresAt: Date; revokedAt: Date | null }, now = new Date()): ShareLinkState {
  if (l.revokedAt) return "revoked";
  if (l.expiresAt <= now) return "expired";
  return "active";
}

/** Look up a share link by its raw token. Returns null for unknown tokens; callers check state. */
export async function findShareLink(token: string) {
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) return null;
  return db.shareLink.findUnique({
    where: { tokenHash: sha256Hex(token) },
    include: {
      session: {
        select: {
          id: true,
          status: true,
          pdfKey: true,
          version: true,
          sessionDate: true,
          startTime: true,
          supersededAt: true,
          archivedAt: true,
          child: { select: { firstName: true, lastName: true } },
        },
      },
    },
  });
}
