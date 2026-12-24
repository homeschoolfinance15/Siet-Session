import { db } from "@/lib/db";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { serveStoredFile } from "@/lib/storage/serve";

/** A file uploaded in Settings. Blank forms are for everyone; the invoice file itself is only for admins. */
export async function GET(req: Request, ctx: { params: Promise<{ documentId: string }> }) {
  try {
    const user = await apiRequireApproved();
    const doc = await db.orgDocument.findUnique({ where: { id: (await ctx.params).documentId } });
    if (!doc || (doc.kind !== "FORM" && user.role !== "ADMIN")) return new Response("Not found", { status: 404 });
    if (!doc.storageKey) return new Response("No blank copy has been uploaded for this form.", { status: 404 });
    const mimeType = doc.mimeType ?? "application/octet-stream";
    const inlineable = mimeType === "application/pdf" || mimeType.startsWith("image/");
    const disposition = new URL(req.url).searchParams.get("download") === "1" || !inlineable ? "attachment" : "inline";
    if (doc.kind === "FORM") {
      await audit({
        actorId: user.id,
        action: disposition === "inline" ? "org_document.view" : "org_document.download",
        targetType: "OrgDocument",
        targetId: doc.id,
        metadata: { name: doc.name },
      });
    }
    return serveStoredFile(doc.storageKey, { fileName: doc.fileName ?? doc.name, contentType: mimeType, disposition });
  } catch (e) {
    return authErrorResponse(e);
  }
}
