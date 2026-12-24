import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { apiResponsibilityForm } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { serveStoredFile } from "@/lib/storage/serve";

export async function GET(req: Request, ctx: { params: Promise<{ formId: string }> }) {
  try {
    const user = await apiRequireApproved();
    const { formId } = await ctx.params;
    const form = await apiResponsibilityForm(user, formId);
    const disposition = new URL(req.url).searchParams.get("download") === "1" ? "attachment" : "inline";
    await audit({
      actorId: user.id,
      action: disposition === "inline" ? "responsibility_form.view" : "responsibility_form.download",
      targetType: "ResponsibilityForm",
      targetId: form.id,
      metadata: { teacherId: form.userId },
    });
    return serveStoredFile(form.storageKey, { fileName: form.fileName, contentType: form.mimeType, disposition });
  } catch (e) {
    return authErrorResponse(e);
  }
}
