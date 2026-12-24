"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { findChildForUser, findSessionForUser } from "@/lib/authz";
import { SIGNED_FORM_CONTENT_TYPES, storage, storageDriverName } from "@/lib/storage";
import { documentCategorySchema } from "@/lib/validation/child";
import { fullName } from "@/lib/utils";

type Result = { ok: true; childId?: string } | { ok: false; error: string };

/** Typed confirmation for deleting a signed note. */
const DELETE_WORD = "DELETE";

/** Best-effort removal of stored files; a missing file never blocks a delete. */
async function removeFiles(keys: (string | null | undefined)[]) {
  const list = keys.filter((k): k is string => !!k);
  if (!list.length || !storageDriverName()) return;
  await storage()
    .delete(list)
    .catch((e) => console.error("[storage] delete failed", e));
}

/**
 * Permanently deletes one session note.
 * - Their teacher or an admin, drafts and signed notes alike.
 * - Signed notes need the word DELETE typed to confirm (they're the billing/audit record).
 * - A note with a newer version (amendment) can't be deleted until that version is deleted.
 * Deleting an amendment that replaced a signed note makes that note current again.
 */
export async function deleteSessionAction(sessionId: string, confirm?: string): Promise<Result> {
  const user = await requireApproved();
  const s = await findSessionForUser(user, sessionId);
  if (!s) return { ok: false, error: "Session not found." };
  const isAdmin = user.role === "ADMIN";

  if (!isAdmin && s.teacherId !== user.id) {
    return { ok: false, error: "Only the teacher who wrote this note or an admin can delete it." };
  }
  if (s.status === "SIGNED" && confirm?.trim() !== DELETE_WORD) return { ok: false, error: `Type ${DELETE_WORD} to confirm.` };

  const newer = await db.session.findFirst({ where: { supersedesId: s.id }, select: { version: true } });
  if (newer) return { ok: false, error: `Delete the newer version (v${newer.version}) of this note first.` };

  await db.$transaction(async (tx) => {
    await tx.shareLink.deleteMany({ where: { sessionId: s.id } });
    if (s.supersedesId && s.status === "SIGNED") {
      await tx.session.update({ where: { id: s.supersedesId }, data: { supersededAt: null } });
    }
    await tx.session.delete({ where: { id: s.id } });
  });
  await removeFiles([s.audioKey, s.signatureKey, s.pdfKey]);
  await audit({
    actorId: user.id,
    action: "session.delete",
    targetType: "Session",
    targetId: s.id,
    metadata: {
      childId: s.childId,
      teacherId: s.teacherId,
      status: s.status,
      version: s.version,
      sessionDate: s.sessionDate.toISOString().slice(0, 10),
      pdfSha256: s.pdfSha256 ?? null,
    },
  });
  revalidatePath(`/children/${s.childId}`);
  revalidatePath("/admin/sessions");
  revalidatePath("/dashboard");
  return { ok: true, childId: s.childId };
}

/**
 * Permanently deletes a child with all their sessions, goals and documents.
 * Type the child's full name to confirm. Teachers can delete their own children only while
 * none of the notes are signed; children with signed notes need an admin.
 */
export async function deleteChildAction(childId: string, confirmName: string): Promise<Result> {
  const user = await requireApproved();
  const child = await findChildForUser(user, childId);
  if (!child) return { ok: false, error: "Child not found." };
  const name = fullName(child);
  if (confirmName.trim().replace(/\s+/g, " ").toLowerCase() !== name.toLowerCase()) {
    return { ok: false, error: `Type "${name}" exactly to confirm.` };
  }
  const signed = await db.session.count({ where: { childId: child.id, status: "SIGNED" } });
  if (signed > 0 && user.role !== "ADMIN") {
    return { ok: false, error: `${name} has ${signed} signed note${signed === 1 ? "" : "s"}. Only an admin can delete this child. You can archive instead.` };
  }

  const [sessions, documents] = await Promise.all([
    db.session.findMany({ where: { childId: child.id }, select: { id: true, audioKey: true, signatureKey: true, pdfKey: true } }),
    db.childDocument.findMany({ where: { childId: child.id }, select: { storageKey: true } }),
  ]);
  const sessionIds = sessions.map((x) => x.id);
  await db.$transaction(async (tx) => {
    await tx.shareLink.deleteMany({ where: { sessionId: { in: sessionIds } } });
    await tx.session.updateMany({ where: { id: { in: sessionIds } }, data: { supersedesId: null } });
    await tx.session.deleteMany({ where: { id: { in: sessionIds } } });
    await tx.childGoal.deleteMany({ where: { childId: child.id } });
    await tx.childDocument.deleteMany({ where: { childId: child.id } });
    await tx.child.delete({ where: { id: child.id } });
  });
  await removeFiles([...sessions.flatMap((x) => [x.audioKey, x.signatureKey, x.pdfKey]), ...documents.map((d) => d.storageKey)]);
  await audit({
    actorId: user.id,
    action: "child.delete",
    targetType: "Child",
    targetId: child.id,
    metadata: { name, nycId: child.nycId, teacherId: child.teacherId, sessions: sessionIds.length, signedSessions: signed, documents: documents.length },
  });
  revalidatePath("/children");
  revalidatePath("/admin/children");
  revalidatePath("/dashboard");
  return { ok: true };
}

const docUpdateSchema = z.object({
  label: z.string().trim().max(160).optional().transform((v) => v || null),
  category: documentCategorySchema,
});

/** Rename a document's label or change its category (the file itself is unchanged). */
export async function updateDocumentAction(documentId: string, input: { label?: string; category: string }): Promise<Result> {
  const user = await requireApproved();
  const doc = await db.childDocument.findUnique({ where: { id: documentId } });
  if (!doc) return { ok: false, error: "Document not found." };
  const child = await findChildForUser(user, doc.childId);
  if (!child) return { ok: false, error: "Document not found." };
  const parsed = docUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  if (parsed.data.category === "PULL_OUT_CONSENT" && !SIGNED_FORM_CONTENT_TYPES.includes(doc.mimeType)) {
    return { ok: false, error: "A signed consent must be a PDF or a photo." };
  }
  await db.childDocument.update({ where: { id: doc.id }, data: parsed.data });
  await audit({
    actorId: user.id,
    action: "document.update",
    targetType: "ChildDocument",
    targetId: doc.id,
    metadata: { childId: child.id, before: { label: doc.label, category: doc.category }, after: parsed.data },
  });
  revalidatePath(`/children/${child.id}`);
  return { ok: true, childId: child.id };
}
