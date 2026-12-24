import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { apiSession } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { serveStoredFile } from "@/lib/storage/serve";
import { noteDownloadName } from "@/lib/pdf/note-file";

/** Signed note PDF: inline by default, `?download=1` for an attachment. Scoped to owner/admin. */
export async function GET(req: Request, ctx: { params: Promise<{ sessionId: string }> }) {
  try {
    const user = await apiRequireApproved();
    const { sessionId } = await ctx.params;
    const s0 = await apiSession(user, sessionId);
    if (s0.status !== "SIGNED" || !s0.pdfKey) return new Response("This note hasn't been signed yet.", { status: 404 });
    const s = await db.session.findUniqueOrThrow({ where: { id: s0.id }, include: { child: { select: { firstName: true, lastName: true } } } });
    const download = new URL(req.url).searchParams.get("download") === "1";
    await audit({
      actorId: user.id,
      action: download ? "session.download" : "session.view_pdf",
      targetType: "Session",
      targetId: s.id,
      metadata: { childId: s.childId, version: s.version },
    });
    return serveStoredFile(s.pdfKey!, {
      fileName: noteDownloadName(s, (await getOrg()).staffTerm),
      contentType: "application/pdf",
      disposition: download ? "attachment" : "inline",
      trusted: true,
    });
  } catch (e) {
    return authErrorResponse(e);
  }
}
