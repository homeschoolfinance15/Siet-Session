import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { apiDocument } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { serveStoredFile } from "@/lib/storage/serve";

export async function GET(req: Request, ctx: { params: Promise<{ documentId: string }> }) {
  try {
    const user = await apiRequireApproved();
    const { documentId } = await ctx.params;
    const doc = await apiDocument(user, documentId);
    const download = new URL(req.url).searchParams.get("download") === "1";
    const inlineable = doc.mimeType === "application/pdf" || doc.mimeType.startsWith("image/");
    const disposition = download || !inlineable ? "attachment" : "inline";
    await audit({
      actorId: user.id,
      action: disposition === "inline" ? "document.view" : "document.download",
      targetType: "ChildDocument",
      targetId: doc.id,
      metadata: { childId: doc.childId },
    });
    return serveStoredFile(doc.storageKey, { fileName: doc.fileName, contentType: doc.mimeType, disposition });
  } catch (e) {
    return authErrorResponse(e);
  }
}
