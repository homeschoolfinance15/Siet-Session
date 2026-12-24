import { makeZip } from "client-zip";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { apiRequireAdmin, authErrorResponse } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { storage } from "@/lib/storage";
import { noteDownloadName } from "@/lib/pdf/note-file";
import { coerceSessionNote } from "@/lib/schema/sessionNote";
import { sessionFilterWhere, type SessionFilterParams } from "@/lib/admin/session-filters";
import { enforceRateLimit, RateLimitError } from "@/lib/rateLimit";
import { durationMinutes, slugifyFilePart, todayISO, toISODate } from "@/lib/utils";

export const maxDuration = 300;
const MAX_FILES = 2000;

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formula injection and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/**
 * Streams a ZIP of signed note PDFs matching the admin session filters. Files are read
 * from storage one at a time while the ZIP is being written, so memory stays flat.
 */
export async function GET(req: Request) {
  try {
    const admin = await apiRequireAdmin();
    await enforceRateLimit(`export:${admin.id}`, 20, 3600);
    const p = Object.fromEntries(new URL(req.url).searchParams) as SessionFilterParams;
    const org = await getOrg();
    const where = { AND: [sessionFilterWhere(p, org.timeZone), { status: "SIGNED" as const, pdfKey: { not: null } }] };
    const count = await db.session.count({ where });
    if (count === 0) return new Response("No signed notes match these filters.", { status: 404 });
    if (count > MAX_FILES) {
      return new Response(`That's ${count} notes; narrow the filters to ${MAX_FILES} or fewer per export.`, { status: 413 });
    }
    const sessions = await db.session.findMany({
      where,
      orderBy: [{ sessionDate: "asc" }, { startTime: "asc" }, { version: "asc" }],
      select: {
        id: true,
        version: true,
        sessionDate: true,
        startTime: true,
        endTime: true,
        formData: true,
        signedAt: true,
        signedName: true,
        pdfKey: true,
        pdfSha256: true,
        supersededAt: true,
        child: { select: { firstName: true, lastName: true, nycId: true } },
        teacher: { select: { name: true } },
      },
    });
    await audit({
      actorId: admin.id,
      action: "export.zip",
      targetType: "Session",
      metadata: { count, filters: JSON.parse(JSON.stringify(p)) },
    });

    const st = storage();
    const missing: string[] = [];
    async function* entries() {
      const rows: string[] = [
        ["file", "child_last", "child_first", "nyc_id", "session_date", "start", "end", "type", "hours", "teacher", "signed_by", "signed_at", "version", "superseded", "sha256"]
          .map(csvCell)
          .join(","),
      ];
      for (const s of sessions) {
        const folder = `${slugifyFilePart(s.teacher.name)}/${slugifyFilePart(s.child.lastName)}_${slugifyFilePart(s.child.firstName)}`;
        const name = `${folder}/${noteDownloadName(s, org.staffTerm)}`;
        const obj = await st.get(s.pdfKey!);
        if (!obj) {
          missing.push(name);
          continue;
        }
        // Superseded versions get no hours, so adding up the column never counts a session twice.
        const minutes = s.supersededAt ? null : durationMinutes(s.startTime, s.endTime);
        const hours = minutes == null ? null : Math.round((minutes / 60) * 100) / 100;
        rows.push(
          [name, s.child.lastName, s.child.firstName, s.child.nycId, toISODate(s.sessionDate), s.startTime, s.endTime, coerceSessionNote(s.formData).session_type, hours, s.teacher.name, s.signedName, s.signedAt?.toISOString(), s.version, s.supersededAt ? "yes" : "no", s.pdfSha256]
            .map(csvCell)
            .join(","),
        );
        yield { name, input: obj.stream, size: obj.size, lastModified: s.signedAt ?? new Date() };
      }
      if (missing.length) rows.push("", csvCell(`Missing from storage: ${missing.join("; ")}`));
      yield { name: "manifest.csv", input: rows.join("\r\n") + "\r\n", lastModified: new Date() };
    }

    return new Response(makeZip(entries()), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${slugifyFilePart(org.staffTerm)}_Notes_${todayISO(org.timeZone)}.zip"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof RateLimitError) return new Response(e.message, { status: 429 });
    return authErrorResponse(e);
  }
}
