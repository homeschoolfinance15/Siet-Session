"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireApproved } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { findChildForUser, findSignableForm } from "@/lib/authz";
import { fromISODate, todayISO, toISODate } from "@/lib/utils";
import { childSchema, documentCategorySchema, firstAttendSchema, goalSchema } from "@/lib/validation/child";
import { formToObject, type FormState } from "@/lib/validation/auth";
import {
  storage,
  storagePaths,
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_MAX_BYTES,
  SIGNED_FORM_CONTENT_TYPES,
} from "@/lib/storage";

const CHILD_KEYS = ["firstName", "lastName", "nycId", "dob", "site", "mandateFrequency", "mandateMinutes", "indirectFrequency", "indirectMinutes", "notes"];

async function duplicateNycIdWarning(nycId: string, excludeId?: string) {
  const dup = await db.child.count({
    where: { nycId: { equals: nycId, mode: "insensitive" }, archivedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) },
  });
  return dup > 0;
}

export async function createChildAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireApproved();
  const values = formToObject(fd, [...CHILD_KEYS, "teacherId"]);
  const parsed = childSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const d = parsed.data;

  // Teachers add children to their own caseload; admins choose the teacher.
  let teacherId = user.id;
  if (user.role === "ADMIN") {
    const chosen = values.teacherId
      ? await db.user.findFirst({ where: { id: values.teacherId, status: "APPROVED" }, select: { id: true } })
      : null;
    if (!chosen) return { fieldErrors: { teacherId: ["Choose an approved teacher"] }, values };
    teacherId = chosen.id;
  }

  if (fd.get("confirmDuplicate") !== "1" && (await duplicateNycIdWarning(d.nycId))) {
    return {
      values,
      error: "DUPLICATE_NYC_ID",
      message: `Another child already has ${(await getOrg()).childIdLabel} # ${d.nycId}. Double-check the number. You can still save if it's correct.`,
    };
  }

  const child = await db.child.create({
    data: { ...d, dob: fromISODate(d.dob), teacherId },
  });
  await audit({ actorId: user.id, action: "child.create", targetType: "Child", targetId: child.id, metadata: { teacherId } });
  revalidatePath("/admin/children");
  redirect(`/children/${child.id}?tab=details&created=1`);
}

export async function updateChildAction(childId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireApproved();
  const child = await findChildForUser(user, childId);
  if (!child) return { error: "Child not found" };
  const values = formToObject(fd, CHILD_KEYS);
  const parsed = childSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const d = parsed.data;

  if (
    fd.get("confirmDuplicate") !== "1" &&
    d.nycId.toLowerCase() !== child.nycId.toLowerCase() &&
    (await duplicateNycIdWarning(d.nycId, child.id))
  ) {
    return {
      values,
      error: "DUPLICATE_NYC_ID",
      message: `Another child already has ${(await getOrg()).childIdLabel} # ${d.nycId}. Double-check the number. You can still save if it's correct.`,
    };
  }

  await db.child.update({ where: { id: child.id }, data: { ...d, dob: fromISODate(d.dob) } });
  const changed = Object.keys(d).filter((k) => {
    const before = (child as Record<string, unknown>)[k];
    const after = (d as Record<string, unknown>)[k];
    return String(before instanceof Date ? before.toISOString().slice(0, 10) : before ?? "") !== String(after ?? "");
  });
  await audit({ actorId: user.id, action: "child.update", targetType: "Child", targetId: child.id, metadata: { changed } });
  revalidatePath(`/children/${child.id}`);
  redirect(`/children/${child.id}?tab=details`);
}

export async function setChildArchivedAction(childId: string, archived: boolean) {
  const user = await requireApproved();
  const child = await findChildForUser(user, childId);
  if (!child) return { ok: false, error: "Child not found" };
  await db.child.update({ where: { id: child.id }, data: { archivedAt: archived ? new Date() : null } });
  await audit({
    actorId: user.id,
    action: archived ? "child.archive" : "child.unarchive",
    targetType: "Child",
    targetId: child.id,
  });
  revalidatePath("/children");
  revalidatePath(`/children/${child.id}`);
  return { ok: true };
}

// ---------- First attend form ----------

/** Submits the child's first attend form, or corrects the date on one already submitted. */
export async function saveFirstAttendAction(childId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireApproved();
  const child = await findChildForUser(user, childId);
  if (!child) return { error: "Child not found" };
  const org = await getOrg();
  if (org.firstAttendRule === "OFF") return { error: "Your organization doesn't use this form." };
  const values = formToObject(fd, ["firstSessionDate"]);
  const parsed = firstAttendSchema(todayISO(org.timeZone)).safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const date = parsed.data.firstSessionDate;
  const before = await db.firstAttendForm.findUnique({ where: { childId: child.id } });
  await db.firstAttendForm.upsert({
    where: { childId: child.id },
    create: { childId: child.id, firstSessionDate: fromISODate(date), submittedById: user.id },
    // A correction keeps who submitted the form and when; the audit log records the change.
    update: { firstSessionDate: fromISODate(date) },
  });
  await audit({
    actorId: user.id,
    action: before ? "child.first_attend_update" : "child.first_attend_submit",
    targetType: "Child",
    targetId: child.id,
    metadata: before ? { from: toISODate(before.firstSessionDate), to: date } : { date },
  });
  revalidatePath(`/children/${child.id}`);
  return { ok: true, message: before ? "Date saved" : `${org.firstAttendName} submitted` };
}

// ---------- IEP goals ----------

const isGoalArea = async (area: string) => (await getOrg()).noteForm.choices.goal_areas.some((c) => c.value === area && !c.hidden);

export async function addGoalAction(childId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireApproved();
  const child = await findChildForUser(user, childId);
  if (!child) return { error: "Child not found" };
  const values = formToObject(fd, ["area", "text"]);
  const parsed = goalSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  if (!(await isGoalArea(parsed.data.area))) return { fieldErrors: { area: ["Choose a goal area"] }, values };
  const goal = await db.childGoal.create({ data: { childId: child.id, ...parsed.data } });
  await audit({ actorId: user.id, action: "goal.create", targetType: "ChildGoal", targetId: goal.id, metadata: { childId } });
  revalidatePath(`/children/${child.id}`);
  return { ok: true, message: "Goal added" };
}

export async function updateGoalAction(goalId: string, input: { area?: string; text?: string; active?: boolean }) {
  const user = await requireApproved();
  const goal = await db.childGoal.findUnique({ where: { id: goalId } });
  if (!goal) return { ok: false, error: "Goal not found" };
  const child = await findChildForUser(user, goal.childId);
  if (!child) return { ok: false, error: "Goal not found" };
  const data: { area?: z.infer<typeof goalSchema>["area"]; text?: string; active?: boolean } = {};
  if (input.area !== undefined || input.text !== undefined) {
    const parsed = goalSchema.safeParse({ area: input.area ?? goal.area, text: input.text ?? goal.text });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid goal" };
    if (parsed.data.area !== goal.area && !(await isGoalArea(parsed.data.area))) return { ok: false, error: "Choose a goal area" };
    Object.assign(data, parsed.data);
  }
  if (typeof input.active === "boolean") data.active = input.active;
  await db.childGoal.update({ where: { id: goal.id }, data });
  await audit({ actorId: user.id, action: "goal.update", targetType: "ChildGoal", targetId: goal.id, metadata: { childId: child.id, ...data } });
  revalidatePath(`/children/${child.id}`);
  return { ok: true };
}

// ---------- Documents ----------

const registerSchema = z.object({
  childId: z.string().min(1),
  pathname: z.string().min(1).max(500),
  fileName: z.string().trim().min(1).max(255),
  category: documentCategorySchema,
  /** Set when this is a signed copy of one of the organization's forms */
  orgFormId: z.string().min(1).optional(),
  label: z.string().trim().max(160).optional(),
});

/** Called by the browser after a direct-to-storage upload finished. Verifies and records it. */
export async function registerDocumentAction(input: z.infer<typeof registerSchema>) {
  const user = await requireApproved();
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload" };
  const { childId, pathname, fileName, category, orgFormId, label } = parsed.data;
  const child = await findChildForUser(user, childId);
  if (!child) return { ok: false, error: "Child not found" };
  if (!pathname.startsWith(storagePaths.documentPrefix(child.id)) || pathname.includes("..")) {
    return { ok: false, error: "Upload path not allowed" };
  }
  if (orgFormId && !(await findSignableForm(orgFormId, "CHILD"))) return { ok: false, error: "This form no longer asks for signed copies." };
  const st = storage();
  const info = await st.head(pathname);
  if (!info) return { ok: false, error: "Upload not found. Please try again." };
  const contentType = info.contentType.split(";")[0]!.trim().toLowerCase();
  if (info.size > DOCUMENT_MAX_BYTES || !DOCUMENT_CONTENT_TYPES.includes(contentType)) {
    await st.delete(pathname).catch(() => {});
    return { ok: false, error: "File type or size not allowed (PDF, image or Word, max 20 MB)." };
  }
  if (orgFormId && !SIGNED_FORM_CONTENT_TYPES.includes(contentType)) {
    await st.delete(pathname).catch(() => {});
    return { ok: false, error: "Upload the signed form as a PDF or a photo." };
  }
  const existing = await db.childDocument.findUnique({ where: { storageKey: pathname } });
  if (existing) return { ok: true, id: existing.id };
  const doc = await db.childDocument.create({
    data: {
      childId: child.id,
      uploadedById: user.id,
      category,
      orgFormId,
      label: label || null,
      fileName,
      mimeType: contentType,
      sizeBytes: info.size,
      storageKey: pathname,
    },
  });
  await audit({
    actorId: user.id,
    action: "document.upload",
    targetType: "ChildDocument",
    targetId: doc.id,
    metadata: { childId: child.id, category, orgFormId: orgFormId ?? null, sizeBytes: info.size, mimeType: contentType },
  });
  revalidatePath(`/children/${child.id}`);
  return { ok: true, id: doc.id };
}

export async function deleteDocumentAction(documentId: string) {
  const user = await requireApproved();
  const doc = await db.childDocument.findUnique({ where: { id: documentId }, include: { child: true } });
  if (!doc) return { ok: false, error: "Not found" };
  const child = await findChildForUser(user, doc.childId);
  if (!child) return { ok: false, error: "Not found" };
  await storage().delete(doc.storageKey).catch((e) => console.error("[storage] delete failed", e));
  await db.childDocument.delete({ where: { id: doc.id } });
  await audit({
    actorId: user.id,
    action: "document.delete",
    targetType: "ChildDocument",
    targetId: doc.id,
    metadata: { childId: child.id, fileName: doc.fileName, category: doc.category },
  });
  revalidatePath(`/children/${child.id}`);
  return { ok: true };
}
