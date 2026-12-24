import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getClientIp } from "@/lib/request";
import { rateLimit } from "@/lib/rateLimit";
import { findShareLink, shareLinkState } from "@/lib/share/links";
import { serveStoredFile } from "@/lib/storage/serve";
import { getOrg } from "@/lib/org";
import { noteDownloadName } from "@/lib/pdf/note-file";

/** Public, token-authorized PDF access. Every access is counted and audited. */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const ip = await getClientIp();
  const rl = await rateLimit(`share:access:ip:${ip ?? "unknown"}`, 120, 3600);
  if (!rl.ok) return new Response("Too many requests", { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });
  const { token } = await ctx.params;
  const link = await findShareLink(token);
  if (!link || shareLinkState(link) !== "active" || link.session.status !== "SIGNED" || !link.session.pdfKey || link.session.archivedAt) {
    return new Response("This link has expired or is no longer available.", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const download = new URL(req.url).searchParams.get("download") === "1";
  await db.shareLink.update({ where: { id: link.id }, data: { accessCount: { increment: 1 }, lastAccessAt: new Date() } });
  await audit({
    actorId: null,
    action: "share.access",
    targetType: "ShareLink",
    targetId: link.id,
    metadata: { sessionId: link.sessionId, download },
    ip,
  });
  const res = await serveStoredFile(link.session.pdfKey, {
    fileName: noteDownloadName(link.session, (await getOrg()).staffTerm),
    contentType: "application/pdf",
    disposition: download ? "attachment" : "inline",
    trusted: true,
  });
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}
