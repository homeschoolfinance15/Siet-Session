import { db } from "@/lib/db";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { apiChild, sessionScope } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { contentDisposition } from "@/lib/storage";
import { renderServiceFormPdf, type ServiceFormInput } from "@/lib/pdf/serviceFormPdf";
import { coerceSessionNote, normalizeSessionNote } from "@/lib/schema/sessionNote";
import { parseServicePeriod } from "@/lib/service-form";
import { fromISODate, slugifyFilePart, toISODate } from "@/lib/utils";

/**
 * The SEIT Service Form for one child, filled in from the signed sessions of a month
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
      select: { teacherId: true, sessionDate: true, startTime: true, endTime: true, site: true, formData: true, teacher: { select: { name: true } } },
    });
    if (!sessions.length) return new Response(`No signed sessions for ${period.label}.`, { status: 404 });

    const byTeacher = new Map<string, ServiceFormInput["providers"][number]>();
    for (const s of sessions) {
      const note = normalizeSessionNote(coerceSessionNote(s.formData));
      if (!byTeacher.has(s.teacherId)) byTeacher.set(s.teacherId, { name: s.teacher.name, sessions: [] });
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

    const settings = await db.appSettings.findUnique({ where: { id: "singleton" }, select: { orgName: true } });
    const pdf = await renderServiceFormPdf({ orgName: settings?.orgName || "Almond Tree NY Inc.", child, period, providers: [...byTeacher.values()] });
    await audit({
      actorId: user.id,
      action: "child.service_form",
      targetType: "Child",
      targetId: child.id,
      metadata: { period: period.value, sessions: sessions.length },
    });
    const name = `${slugifyFilePart(child.lastName)}_${slugifyFilePart(child.firstName)}_SEIT_Service_Form_${period.value}.pdf`;
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition("inline", name),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return authErrorResponse(e);
  }
}
