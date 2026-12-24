"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireApproved } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { canEditSession, findChildForUser, findSessionForUser } from "@/lib/authz";
import { needsFirstAttendForm } from "@/lib/first-attend";
import { emptySessionNote } from "@/lib/schema/sessionNote";
import { sessionHeaderSchema } from "@/lib/validation/session";
import { formToObject, type FormState } from "@/lib/validation/auth";
import { fromISODate, toISODate } from "@/lib/utils";

export async function createSessionAction(childId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireApproved();
  const child = await findChildForUser(user, childId);
  if (!child || child.teacherId !== user.id) return { error: "Only the child's teacher can log sessions." };
  if (child.archivedAt) return { error: "This child is archived. Restore them first." };
  if (await needsFirstAttendForm(child.id)) {
    return { error: `${(await getOrg()).firstAttendName}: submit it for this child before starting session notes.` };
  }
  const values = formToObject(fd, ["sessionDate", "startTime", "endTime", "site"]);
  const parsed = sessionHeaderSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const d = parsed.data;
  const session = await db.session.create({
    data: {
      childId: child.id,
      teacherId: user.id,
      sessionDate: fromISODate(d.sessionDate),
      startTime: d.startTime,
      endTime: d.endTime,
      site: d.site ?? child.site,
      status: "DRAFT",
      formData: emptySessionNote(),
      aiFilledFields: [],
    },
  });
  await audit({ actorId: user.id, action: "session.create", targetType: "Session", targetId: session.id, metadata: { childId: child.id } });
  redirect(`/sessions/${session.id}`);
}

export async function updateSessionHeaderAction(sessionId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireApproved();
  const s = await findSessionForUser(user, sessionId);
  if (!s || !canEditSession(user, s)) return { error: "This session can't be edited." };
  const values = formToObject(fd, ["sessionDate", "startTime", "endTime", "site"]);
  const parsed = sessionHeaderSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const d = parsed.data;
  await db.session.update({
    where: { id: s.id },
    data: { sessionDate: fromISODate(d.sessionDate), startTime: d.startTime, endTime: d.endTime, site: d.site },
  });
  await audit({
    actorId: user.id,
    action: "session.update_header",
    targetType: "Session",
    targetId: s.id,
    metadata: { from: { date: toISODate(s.sessionDate), start: s.startTime, end: s.endTime }, to: { date: d.sessionDate, start: d.startTime, end: d.endTime } },
  });
  revalidatePath(`/sessions/${s.id}`);
  return { ok: true, message: "Session details saved" };
}

/** Drafts can be archived (never hard-deleted). Signed notes cannot. */
export async function archiveDraftAction(sessionId: string) {
  const user = await requireApproved();
  const s = await findSessionForUser(user, sessionId);
  if (!s || !canEditSession(user, s)) return { ok: false, error: "Only unsigned drafts can be archived." };
  await db.session.update({ where: { id: s.id }, data: { archivedAt: new Date() } });
  await audit({ actorId: user.id, action: "session.archive", targetType: "Session", targetId: s.id });
  revalidatePath(`/children/${s.childId}`);
  return { ok: true, childId: s.childId };
}
