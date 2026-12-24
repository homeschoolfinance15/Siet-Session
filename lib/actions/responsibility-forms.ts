"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { findResponsibilityFormForUser, findResponsibilityFormTeacher, findSignableForm } from "@/lib/authz";
import { DOCUMENT_MAX_BYTES, SIGNED_FORM_CONTENT_TYPES, storage, storagePaths } from "@/lib/storage";

const registerSchema = z.object({
  userId: z.string().min(1),
  orgFormId: z.string().min(1),
  pathname: z.string().min(1).max(500),
  fileName: z.string().trim().min(1).max(255),
});

type Result = { ok: true } | { ok: false; error: string };

function revalidate(userId: string) {
  revalidatePath("/profile");
  revalidatePath("/dashboard");
  revalidatePath("/admin/teachers");
  revalidatePath(`/admin/teachers/${userId}`);
}

/** Called by the browser after a direct-to-storage upload finished. Verifies and records it. */
export async function registerResponsibilityFormAction(input: z.infer<typeof registerSchema>): Promise<Result> {
  const user = await requireApproved();
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload" };
  const { userId, orgFormId, pathname, fileName } = parsed.data;
  const teacher = await findResponsibilityFormTeacher(user, userId);
  if (!teacher) return { ok: false, error: "Teacher not found" };
  if (!pathname.startsWith(storagePaths.responsibilityFormPrefix(teacher.id)) || pathname.includes("..")) {
    return { ok: false, error: "Upload path not allowed" };
  }
  if (!(await findSignableForm(orgFormId, "TEACHER"))) return { ok: false, error: "This form no longer asks for signed copies." };
  const st = storage();
  const info = await st.head(pathname);
  if (!info) return { ok: false, error: "Upload not found. Please try again." };
  const contentType = info.contentType.split(";")[0]!.trim().toLowerCase();
  if (info.size > DOCUMENT_MAX_BYTES || !SIGNED_FORM_CONTENT_TYPES.includes(contentType)) {
    await st.delete(pathname).catch(() => {});
    return { ok: false, error: "Upload the signed form as a PDF or a photo, up to 20 MB." };
  }
  if (await db.responsibilityForm.findUnique({ where: { storageKey: pathname }, select: { id: true } })) return { ok: true };
  const form = await db.responsibilityForm.create({
    data: { userId: teacher.id, orgFormId, uploadedById: user.id, fileName, mimeType: contentType, sizeBytes: info.size, storageKey: pathname },
  });
  await audit({
    actorId: user.id,
    action: "responsibility_form.upload",
    targetType: "ResponsibilityForm",
    targetId: form.id,
    metadata: { teacherId: teacher.id, orgFormId, sizeBytes: info.size, mimeType: contentType },
  });
  revalidate(teacher.id);
  return { ok: true };
}

export async function deleteResponsibilityFormAction(formId: string): Promise<Result> {
  const user = await requireApproved();
  const form = await findResponsibilityFormForUser(user, formId);
  if (!form) return { ok: false, error: "Not found" };
  await storage().delete(form.storageKey).catch((e) => console.error("[storage] delete failed", e));
  await db.responsibilityForm.delete({ where: { id: form.id } });
  await audit({
    actorId: user.id,
    action: "responsibility_form.delete",
    targetType: "ResponsibilityForm",
    targetId: form.id,
    metadata: { teacherId: form.userId, fileName: form.fileName },
  });
  revalidate(form.userId);
  return { ok: true };
}
