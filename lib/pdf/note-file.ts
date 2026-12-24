import "server-only";
import { db } from "@/lib/db";
import { getOrg, getOrgLogo } from "@/lib/org";
import { coerceSessionNote } from "@/lib/schema/sessionNote";
import { mandateForType, slugifyFilePart, toISODate } from "@/lib/utils";
import type { NotePdfInput } from "./sessionNotePdf";

/** `{LastName}_{FirstName}_{SEIT}_Note_{YYYY-MM-DD}_{HHmm}.pdf` (amendments get a `_v{n}` suffix). */
export function noteDownloadName(s: {
  child: { firstName: string; lastName: string };
  sessionDate: Date | string;
  startTime: string;
  version: number;
}, staffTerm: string) {
  const base = `${slugifyFilePart(s.child.lastName)}_${slugifyFilePart(s.child.firstName)}_${slugifyFilePart(staffTerm)}_Note_${toISODate(s.sessionDate)}_${s.startTime.replace(":", "")}`;
  return `${base}${s.version > 1 ? `_v${s.version}` : ""}.pdf`;
}

/** Everything the PDF needs, loaded from the DB (signature supplied by the caller). */
export async function loadNotePdfInput(sessionId: string, signature: NotePdfInput["signature"]): Promise<NotePdfInput> {
  const s = await db.session.findUniqueOrThrow({
    where: { id: sessionId },
    include: { child: true, teacher: { select: { name: true } }, supersedes: { select: { signedAt: true } }, narrative: { select: { text: true } } },
  });
  const note = coerceSessionNote(s.formData);
  const [org, logo] = await Promise.all([getOrg(), getOrgLogo()]);
  return {
    org: { name: org.name, address: org.address, logo, color: org.brandColor, childIdLabel: org.childIdLabel, staffTerm: org.staffTerm },
    timeZone: org.timeZone,
    child: { firstName: s.child.firstName, lastName: s.child.lastName, nycId: s.child.nycId, dob: toISODate(s.child.dob) },
    seitName: s.teacher.name,
    site: s.site,
    sessionDate: toISODate(s.sessionDate),
    startTime: s.startTime,
    endTime: s.endTime,
    mandate: mandateForType(s.child, note.session_type),
    note,
    form: org.noteForm,
    narrative: s.narrative?.text ?? null,
    signature,
    version: s.version,
    amendmentOf: s.supersedes?.signedAt ? { signedAt: s.supersedes.signedAt } : null,
  };
}
