import { completeAiNote, dropUnknownChoices } from "@/lib/ai/responseSchema";
import { apiRequireAdmin, authErrorResponse } from "@/lib/auth/dal";
import { getOrg, getOrgLogo } from "@/lib/org";
import { sampleNote, samplePdfInput } from "@/lib/pdf/sample";
import { renderSessionNotePdf } from "@/lib/pdf/sessionNotePdf";
import type { SessionNote } from "@/lib/schema/sessionNote";

/** A made-up session note, printed with the organization's saved settings. */
export async function GET() {
  try {
    await apiRequireAdmin();
    const [org, logo] = await Promise.all([getOrg(), getOrgLogo()]);
    const note = dropUnknownChoices(completeAiNote(sampleNote(), org.noteForm) as SessionNote, org.noteForm).note;
    const pdf = await renderSessionNotePdf(
      samplePdfInput(note, {
        org: { name: org.name, address: org.address, logo, color: org.brandColor, childIdLabel: org.childIdLabel, staffTerm: org.staffTerm },
        timeZone: org.timeZone,
        form: org.noteForm,
      }),
    );
    return new Response(Buffer.from(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="session-note-preview.pdf"', "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return authErrorResponse(e);
  }
}
