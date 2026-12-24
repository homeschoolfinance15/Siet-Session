"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { getOrg } from "@/lib/org";
import { canEditSession, findSessionForUser } from "@/lib/authz";
import { sha256Hex } from "@/lib/crypto";
import { coerceSessionNote, normalizeSessionNote, upgradeDraftNote } from "@/lib/schema/sessionNote";
import { validateForSigning } from "@/lib/validation/signing";
import { renderSessionNotePdf } from "@/lib/pdf/sessionNotePdf";
import { loadNotePdfInput } from "@/lib/pdf/note-file";
import { decodeSignaturePng } from "@/lib/signature";
import { readAll, storage, storageDriverName, storagePaths, STORAGE_MESSAGE } from "@/lib/storage";
import { enforceRateLimit, RateLimitError } from "@/lib/rateLimit";
import { toISODate } from "@/lib/utils";

const signInput = z.object({
  signature: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("draw"), dataUrl: z.string().max(600_000) }),
    z.object({ kind: z.literal("type"), dataUrl: z.string().max(600_000), typed: z.string().trim().min(2).max(80) }),
    z.object({ kind: z.literal("default") }),
  ]),
  certificationNumber: z.string().trim().max(60).nullable(),
  title: z.string().trim().max(80).nullable(),
  saveAsDefault: z.boolean(),
  confirmWarnings: z.boolean(),
  certify: z.literal(true, { error: "Check the certification box to sign." }),
  /** The certification the teacher saw. It must still be the organization's, because it's printed on the note. */
  certification: z.string().max(300),
  /** updatedAt the client last saw — guards against signing content the teacher hasn't seen. */
  expectedUpdatedAt: z.string().nullable(),
});

export type SignInput = z.input<typeof signInput>;
export type SignResult =
  | { ok: true; signedAt: string }
  | { ok: false; error: string; errors?: Record<string, string>; warnings?: { path: string; message: string }[] };

/** Thrown inside the signing transaction to roll it back. */
class NarrativeChanged extends Error {}

export async function signSessionAction(sessionId: string, input: SignInput): Promise<SignResult> {
  const user = await requireApproved();
  const parsed = signInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid signature details." };
  const d = parsed.data;

  const s = await findSessionForUser(user, sessionId);
  if (!s) return { ok: false, error: "Session not found." };
  if (!canEditSession(user, s)) {
    return { ok: false, error: s.status === "SIGNED" ? "This note is already signed." : "Only the session's teacher can sign this note." };
  }
  try {
    await enforceRateLimit(`sign:${user.id}`, 30, 3600);
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: e.message };
    throw e;
  }
  if (d.expectedUpdatedAt && new Date(d.expectedUpdatedAt).getTime() !== s.updatedAt.getTime()) {
    return { ok: false, error: "The note changed on the server (maybe in another tab). Reload the page, review, and sign again." };
  }

  // ---- Server-side re-validation (never trust the client) ----
  const [child, org] = await Promise.all([db.child.findUniqueOrThrow({ where: { id: s.childId } }), getOrg()]);
  if (d.certification !== org.noteForm.certification) {
    return { ok: false, error: "The wording you certify was changed in Settings. Reload the page, read it, and sign again." };
  }
  const note = normalizeSessionNote(upgradeDraftNote(coerceSessionNote(s.formData)));
  const check = validateForSigning(note, { startTime: s.startTime, endTime: s.endTime, mandateMinutes: child.mandateMinutes, indirectMinutes: child.indirectMinutes }, org.noteForm);
  if (Object.keys(check.errors).length) {
    return { ok: false, error: "Some required items are missing. Fix them and sign again.", errors: check.errors };
  }
  if (check.warnings.length && !d.confirmWarnings) {
    return { ok: false, error: "Please review and confirm the warnings before signing.", warnings: check.warnings };
  }

  // ---- Signature image ----
  if (!storageDriverName()) return { ok: false, error: STORAGE_MESSAGE };
  const st = storage();
  let png: Buffer | null = null;
  if (d.signature.kind === "default") {
    if (!user.defaultSignatureKey) return { ok: false, error: "You don't have a saved signature yet. Draw or type one." };
    const obj = await st.get(user.defaultSignatureKey);
    png = obj ? await readAll(obj.stream) : null;
    if (!png) return { ok: false, error: "Your saved signature couldn't be loaded. Draw or type one instead." };
  } else {
    png = decodeSignaturePng(d.signature.dataUrl);
    if (!png) return { ok: false, error: "The signature couldn't be read. Clear it and try again." };
  }

  const certificationNumber = d.certificationNumber || user.certificationNumber || null;
  const title = d.title || user.title || null;
  const signedAt = new Date();
  const signedName = user.name;

  // ---- Generate & store the PDF ----
  const pdfInput = await loadNotePdfInput(s.id, { png, signedName, certificationNumber, title, signedAt });
  pdfInput.note = note;
  pdfInput.form = org.noteForm;
  const pdf = await renderSessionNotePdf(pdfInput);
  const pdfSha256 = sha256Hex(Buffer.from(pdf));
  const folder = storagePaths.sessionFolder(s.childId, toISODate(s.sessionDate), s.startTime, s.id);
  const pdfKey = storagePaths.pdfForSession(folder, s.version);
  const signatureKey = storagePaths.signatureForSession(folder, s.version);
  await st.put(signatureKey, png, { contentType: "image/png" });
  await st.put(pdfKey, pdf, { contentType: "application/pdf" });

  // ---- Lock atomically: only if still the same unsigned draft we validated ----
  const locked = await db
    .$transaction(async (tx) => {
    const r = await tx.session.updateMany({
      where: { id: s.id, status: "DRAFT", updatedAt: s.updatedAt, supersededAt: null, archivedAt: null },
      data: {
        status: "SIGNED",
        formData: note,
        noteForm: org.noteForm,
        signedAt,
        signedById: user.id,
        signedName,
        certificationNumber,
        title,
        signatureKey,
        pdfKey,
        pdfSha256,
      },
    });
    if (r.count !== 1) return false;
    const n = await tx.sessionNarrative.findUnique({ where: { sessionId: s.id }, select: { text: true } });
    if ((n?.text ?? null) !== (pdfInput.narrative ?? null)) throw new NarrativeChanged();
    if (s.supersedesId) {
      await tx.session.update({ where: { id: s.supersedesId }, data: { supersededAt: signedAt } });
    }
    return true;
  })
    .catch((e) => {
      if (e instanceof NarrativeChanged) return false;
      throw e;
    });
  if (!locked) {
    await st.delete([pdfKey, signatureKey]).catch(() => {});
    return { ok: false, error: "The note changed while signing. Reload the page and try again." };
  }

  // Remember the certification # and title on the profile so they're pre-filled next time.
  const profileUpdate: { certificationNumber?: string; title?: string } = {};
  if (d.certificationNumber && d.certificationNumber !== user.certificationNumber) profileUpdate.certificationNumber = d.certificationNumber;
  if (d.title && d.title !== user.title) profileUpdate.title = d.title;
  if (Object.keys(profileUpdate).length) await db.user.update({ where: { id: user.id }, data: profileUpdate });
  if (d.saveAsDefault && d.signature.kind !== "default") await saveDefaultSignature(user.id, user.defaultSignatureKey, png);

  await audit({
    actorId: user.id,
    action: "session.sign",
    targetType: "Session",
    targetId: s.id,
    metadata: {
      childId: s.childId,
      version: s.version,
      pdfSha256,
      signatureMethod: d.signature.kind,
      warningsConfirmed: check.warnings.map((w) => w.path),
      supersedes: s.supersedesId,
    },
  });
  if (s.supersedesId) revalidatePath(`/sessions/${s.supersedesId}`);
  revalidatePath(`/sessions/${s.id}`);
  revalidatePath(`/children/${s.childId}`);
  return { ok: true, signedAt: signedAt.toISOString() };
}

async function saveDefaultSignature(userId: string, oldKey: string | null, png: Buffer) {
  const st = storage();
  const key = storagePaths.defaultSignature(userId);
  await st.put(key, png, { contentType: "image/png" });
  await db.user.update({ where: { id: userId }, data: { defaultSignatureKey: key } });
  if (oldKey) await st.delete(oldKey).catch(() => {});
  await audit({ actorId: userId, action: "user.signature_update", targetType: "User", targetId: userId });
}

export async function saveDefaultSignatureAction(dataUrl: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireApproved();
  const png = decodeSignaturePng(dataUrl);
  if (!png) return { ok: false, error: "The signature couldn't be read. Clear it and try again." };
  await saveDefaultSignature(user.id, user.defaultSignatureKey, png);
  revalidatePath("/profile");
  return { ok: true };
}

export async function clearDefaultSignatureAction(): Promise<{ ok: boolean }> {
  const user = await requireApproved();
  if (user.defaultSignatureKey) {
    await db.user.update({ where: { id: user.id }, data: { defaultSignatureKey: null } });
    await storage().delete(user.defaultSignatureKey).catch(() => {});
    await audit({ actorId: user.id, action: "user.signature_update", targetType: "User", targetId: user.id, metadata: { cleared: true } });
  }
  revalidatePath("/profile");
  return { ok: true };
}

/**
 * Start (or resume) an amendment: a new draft copied from a signed note. The original stays
 * signed and is marked "Superseded" only once the amendment is signed.
 */
export async function createAmendmentAction(sessionId: string): Promise<{ ok: false; error: string } | void> {
  const user = await requireApproved();
  const s = await findSessionForUser(user, sessionId);
  if (!s || s.teacherId !== user.id) return { ok: false, error: "Only the teacher who signed this note can amend it." };
  if (s.status !== "SIGNED" || s.supersededAt) return { ok: false, error: "Only the current signed version can be amended." };

  const existing = await db.session.findUnique({ where: { supersedesId: s.id } });
  if (existing) {
    if (existing.archivedAt && existing.status === "DRAFT") {
      await db.session.update({ where: { id: existing.id }, data: { archivedAt: null } });
    }
    redirect(`/sessions/${existing.id}`);
  }
  const amendment = await db.session.create({
    data: {
      childId: s.childId,
      teacherId: s.teacherId,
      sessionDate: s.sessionDate,
      startTime: s.startTime,
      endTime: s.endTime,
      site: s.site,
      status: "DRAFT",
      formData: s.formData ?? {},
      aiFilledFields: [],
      transcript: s.transcript,
      aiModel: s.aiModel,
      version: s.version + 1,
      supersedesId: s.id,
    },
  });
  const narrative = await db.sessionNarrative.findUnique({ where: { sessionId: s.id }, select: { text: true } });
  if (narrative) await db.sessionNarrative.create({ data: { sessionId: amendment.id, text: narrative.text, updatedById: user.id } });
  await audit({
    actorId: user.id,
    action: "session.amend",
    targetType: "Session",
    targetId: amendment.id,
    metadata: { supersedes: s.id, version: amendment.version, childId: s.childId },
  });
  revalidatePath(`/children/${s.childId}`);
  redirect(`/sessions/${amendment.id}`);
}
