"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireApproved, type CurrentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { findSessionForUser } from "@/lib/authz";
import { coerceSessionNote, upgradeDraftNote } from "@/lib/schema/sessionNote";
import { generateNarrative, hasNarrativeContent } from "@/lib/narrative";
import { durationMinutes } from "@/lib/utils";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const MAX = 8000;

const LOCKED = "This note is signed, so its narrative is part of the signed PDF. To change it, use Amend.";

/** The session's teacher or an admin, while the note is a draft (the narrative is printed in the signed PDF). */
async function loadEditable(user: CurrentUser, sessionId: string) {
  const s = await findSessionForUser(user, sessionId);
  if (!s || (s.teacherId !== user.id && user.role !== "ADMIN")) return { error: "Session not found." } as const;
  if (s.status !== "DRAFT") return { error: LOCKED } as const;
  return { s };
}

/** Builds a narrative from the session's saved form answers (fixed rules, no AI). Nothing is saved. */
export async function buildSessionNarrativeAction(sessionId: string): Promise<Result<{ text: string; thin: boolean }>> {
  const user = await requireApproved();
  const e = await loadEditable(user, sessionId);
  if (!e.s) return { ok: false, error: e.error ?? "Session not found." };
  const { s } = e;
  const child = await db.child.findUniqueOrThrow({ where: { id: s.childId }, select: { firstName: true } });
  const note = upgradeDraftNote(coerceSessionNote(s.formData));
  const org = await getOrg();
  const text = generateNarrative(note, { childName: child.firstName, minutes: durationMinutes(s.startTime, s.endTime), staffTerm: org.staffTerm, form: org.noteForm });
  return { ok: true, text, thin: !hasNarrativeContent(note) };
}

/** Saves the teacher-approved narrative (create or update). */
export async function saveSessionNarrativeAction(sessionId: string, text: string): Promise<Result<{ updatedAt: string }>> {
  const user = await requireApproved();
  const e = await loadEditable(user, sessionId);
  if (!e.s) return { ok: false, error: e.error ?? "Session not found." };
  const { s } = e;
  const clean = (text ?? "").trim();
  if (!clean) return { ok: false, error: "The narrative is empty. Delete it instead, or add some text." };
  if (clean.length > MAX) return { ok: false, error: `Keep the narrative under ${MAX.toLocaleString()} characters.` };
  const n = await db.sessionNarrative.upsert({
    where: { sessionId: s.id },
    create: { sessionId: s.id, text: clean, updatedById: user.id },
    update: { text: clean, updatedById: user.id },
  });
  await audit({ actorId: user.id, action: "session.narrative_save", targetType: "Session", targetId: s.id, metadata: { length: clean.length } });
  revalidatePath(`/sessions/${s.id}`);
  return { ok: true, updatedAt: n.updatedAt.toISOString() };
}

export async function deleteSessionNarrativeAction(sessionId: string): Promise<Result> {
  const user = await requireApproved();
  const e = await loadEditable(user, sessionId);
  if (!e.s) return { ok: false, error: e.error ?? "Session not found." };
  const { s } = e;
  await db.sessionNarrative.deleteMany({ where: { sessionId: s.id } });
  await audit({ actorId: user.id, action: "session.narrative_delete", targetType: "Session", targetId: s.id });
  revalidatePath(`/sessions/${s.id}`);
  return { ok: true };
}
