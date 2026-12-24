import { db } from "@/lib/db";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { apiChild, sessionScope } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { contentDisposition } from "@/lib/storage";
import { getOrg } from "@/lib/org";
import { renderInvoice, type InvoiceProvider } from "@/lib/invoice/render";
import { loadInvoiceTemplate, pdfHeaders } from "@/lib/invoice/template";
import { renderServiceFormPdf } from "@/lib/pdf/serviceFormPdf";
import { coerceSessionNote, normalizeSessionNote } from "@/lib/schema/sessionNote";
import { parseServicePeriod } from "@/lib/service-form";
import { fromISODate, slugifyFilePart, todayISO, toISODate } from "@/lib/utils";

/**
 * The invoice for one child (the organization's own, or the standard SEIT Service Form), filled in from the signed sessions of a month
 * (`?period=2026-12`) or week (`?period=2026-12-21`), to print and sign by hand.
 * Teachers get their own sessions; admins get everyone's, on separate forms per teacher.
 */
export async function GET(req: Request, ctx: { params: Promise<{ childId: string }> }) {
  try {
    const user = await apiRequireApproved();
    const child = await apiChild(user, (await ctx.params).childId);
    const period = parseServicePeriod(new URL(req.url).searchParams.get("period"));
    if (!period) return new Response("Choose a month or a week.", { status: 400 });

    const sessions = await db.session.findMany({
      where: {
        childId: child.id,
        ...sessionScope(user),
        // Only what was signed, and only the current version of an amended note.
        status: "SIGNED",
        supersededAt: null,
        archivedAt: null,
        sessionDate: { gte: fromISODate(period.from), lte: fromISODate(period.to) },
      },
      orderBy: [{ sessionDate: "asc" }, { startTime: "asc" }],
      select: { teacherId: true, sessionDate: true, startTime: true, endTime: true, site: true, formData: true, teacher: { select: { name: true, certificationNumber: true, title: true } } },
    });
    if (!sessions.length) return new Response(`No signed sessions for ${period.label}.`, { status: 404 });

    const byTeacher = new Map<string, InvoiceProvider>();
    for (const s of sessions) {
      const note = normalizeSessionNote(coerceSessionNote(s.formData));
      if (!byTeacher.has(s.teacherId)) byTeacher.set(s.teacherId, { ...s.teacher, sessions: [] });
      byTeacher.get(s.teacherId)!.sessions.push({
        date: toISODate(s.sessionDate),
        startTime: s.startTime,
        endTime: s.endTime,
        missedDate: note.make_up_session.missed_session_date,
        type: note.session_type,
        location: s.site,
        groupSize: note.format.type === "individual" ? "Individual" : (note.format.group_size?.toString() ?? null),
      });
    }

    const org = await getOrg();
    let pdf: Uint8Array;
    if (org.invoiceTemplateId) {
      const template = await loadInvoiceTemplate(org.invoiceTemplateId);
      // Never print a different invoice than the one the organization chose.
      if (!template) return new Response("Your organization's invoice file couldn't be opened. Ask an admin to check it in Settings → Invoice.", { status: 500 });
      pdf = await renderInvoice(template.pdf, template.layout, {
        org,
        child: { ...child, dob: toISODate(child.dob) },
        period,
        today: todayISO(org.timeZone),
        providers: [...byTeacher.values()],
      });
    } else {
      pdf = await renderServiceFormPdf({ orgName: org.name, preschoolCode: org.preschoolCode, child, period, providers: [...byTeacher.values()] });
    }
    await audit({
      actorId: user.id,
      action: "child.service_form",
      targetType: "Child",
      targetId: child.id,
      metadata: { period: period.value, sessions: sessions.length },
    });
    const kind = org.invoiceTemplateId ? "Invoice" : "SEIT_Service_Form";
    const name = `${slugifyFilePart(child.lastName)}_${slugifyFilePart(child.firstName)}_${kind}_${period.value}.pdf`;
    return new Response(Buffer.from(pdf), { headers: pdfHeaders(contentDisposition("inline", name)) });
  } catch (e) {
    return authErrorResponse(e);
  }
}
