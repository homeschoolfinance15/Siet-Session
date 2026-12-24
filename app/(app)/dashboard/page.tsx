import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, ChevronRight, FilePen, FileText, Plus, Users } from "lucide-react";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireApproved } from "@/lib/auth/dal";
import { PageHeader, EmptyState } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { ChildCard } from "@/components/children/child-card";
import { SessionQuickActions } from "@/components/sessions/session-quick-actions";
import { coerceSessionNote } from "@/lib/schema/sessionNote";
import { durationMinutes, formatDateTime, formatDateUS, formatHours, formatTime12, fromISODate, fullName, todayISO, type Mandate } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

function weekBounds(timeZone: string) {
  const today = fromISODate(todayISO(timeZone));
  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { monday, sunday };
}

/** Logged this week for one child: number of sessions, and minutes by type. */
type WeekDone = { sessions: number; direct: number; indirect: number };

function WeekProgress({ mandate: m, done }: { mandate: Mandate; done: WeekDone }) {
  const parts: { text: string; met: boolean }[] = [];
  const add = (label: string, minutes: number, target: number) =>
    parts.push({ text: `${label}${Math.round((minutes / 60) * 100) / 100} of ${formatHours(target / 60)}`, met: minutes >= target });
  if (m.mandateFrequency && m.mandateMinutes) {
    add(m.indirectFrequency ? "direct " : "", done.direct, m.mandateFrequency * m.mandateMinutes);
  } else if (m.mandateFrequency) {
    // No minutes on file, so hours can't be worked out.
    parts.push({ text: `${done.sessions} of ${m.mandateFrequency} session${m.mandateFrequency === 1 ? "" : "s"}`, met: done.sessions >= m.mandateFrequency });
  }
  if (m.indirectFrequency && m.indirectMinutes) add("indirect ", done.indirect, m.indirectFrequency * m.indirectMinutes);
  if (!parts.length) return null;
  return (
    <p className="px-1 text-xs text-muted-foreground">
      This week:{" "}
      {parts.map((p, i) => (
        <span key={p.text} className={p.met ? "text-signed-fg" : undefined}>
          {i > 0 && " · "}
          {p.text}
        </span>
      ))}
    </p>
  );
}

export default async function Dashboard() {
  const u = await requireApproved();
  const { timeZone } = await getOrg();
  if (u.role === "ADMIN") {
    const hasChildren = await db.child.count({ where: { teacherId: u.id } });
    if (!hasChildren) redirect("/admin");
  }
  const { monday, sunday } = weekBounds(timeZone);
  const [children, drafts, recent] = await Promise.all([
    db.child.findMany({
      where: { teacherId: u.id, archivedAt: null },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      include: {
        sessions: {
          where: { teacherId: u.id, archivedAt: null, supersededAt: null },
          orderBy: [{ sessionDate: "desc" }],
          take: 1,
          select: { sessionDate: true },
        },
        _count: { select: { sessions: { where: { teacherId: u.id, status: "DRAFT", archivedAt: null } } } },
      },
    }),
    db.session.findMany({
      where: { teacherId: u.id, status: "DRAFT", archivedAt: null },
      orderBy: [{ sessionDate: "asc" }, { startTime: "asc" }],
      take: 20,
      include: { child: { select: { firstName: true, lastName: true } } },
    }),
    db.session.findMany({
      where: { teacherId: u.id, status: "SIGNED" },
      orderBy: { signedAt: "desc" },
      take: 5,
      include: { child: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  const weekSessions = await db.session.findMany({
    where: { teacherId: u.id, archivedAt: null, supersededAt: null, sessionDate: { gte: monday, lte: sunday } },
    select: { childId: true, startTime: true, endTime: true, formData: true },
  });
  const formsToSign = await db.orgDocument.findMany({
    where: { kind: "FORM", audience: "TEACHER", collectSigned: true, signedByTeachers: { none: { userId: u.id } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  const weekMap = new Map<string, WeekDone>();
  for (const s of weekSessions) {
    const done = weekMap.get(s.childId) ?? { sessions: 0, direct: 0, indirect: 0 };
    const type = coerceSessionNote(s.formData).session_type === "indirect" ? "indirect" : "direct";
    done.sessions += 1;
    done[type] += Math.max(0, durationMinutes(s.startTime, s.endTime) ?? 0);
    weekMap.set(s.childId, done);
  }

  return (
    <>
      <PageHeader
        title={`Hi, ${u.name.split(" ")[0]}`}
        description={`Week of ${formatDateUS(monday)}`}
        actions={
          <Button asChild variant="outline">
            <Link href="/children/new">
              <Plus /> Add child
            </Link>
          </Button>
        }
      />
      <div className="flex flex-col gap-4">
        {formsToSign.map((f) => (
          <Alert key={f.id} variant="warning" className="items-center">
            <FileText />
            <p className="flex-1">Upload your signed {f.name}.</p>
            <Button asChild size="sm" variant="outline">
              <Link href={`/profile#form-${f.id}`}>Upload</Link>
            </Button>
          </Alert>
        ))}
        {drafts.length > 0 && (
          <Card className="border-draft/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FilePen className="size-5 text-draft-fg" /> Drafts to finish ({drafts.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col divide-y">
                {drafts.map((s) => (
                  <li key={s.id}>
                    <Link href={`/sessions/${s.id}`} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">
                          {fullName(s.child)}
                          {s.version > 1 && <span className="ml-2 text-xs text-muted-foreground">amendment v{s.version}</span>}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {formatDateUS(s.sessionDate)} · {formatTime12(s.startTime)}–{formatTime12(s.endTime)}
                        </p>
                      </div>
                      <span className="text-sm font-medium text-primary">Continue</span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        <section>
          <h2 className="mb-2 text-lg font-semibold">Your children</h2>
          {children.length === 0 ? (
            <EmptyState icon={<Users className="size-6" />} title="No children yet">
              <Button asChild className="mt-2">
                <Link href="/children/new">
                  <Plus /> Add your first child
                </Link>
              </Button>
            </EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {children.map((c) => {
                return (
                  <div key={c.id} className="flex flex-col gap-1">
                    <ChildCard
                      child={{
                        id: c.id,
                        firstName: c.firstName,
                        lastName: c.lastName,
                        nycId: c.nycId,
                        site: c.site,
                        mandateFrequency: c.mandateFrequency,
                        mandateMinutes: c.mandateMinutes,
                        indirectFrequency: c.indirectFrequency,
                        indirectMinutes: c.indirectMinutes,
                        lastSessionDate: c.sessions[0]?.sessionDate ?? null,
                        draftCount: c._count.sessions,
                      }}
                    />
                    <WeekProgress mandate={c} done={weekMap.get(c.id) ?? { sessions: 0, direct: 0, indirect: 0 }} />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {recent.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-signed-fg" /> Recently signed
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col divide-y">
                {recent.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 py-2">
                    <Link href={`/sessions/${s.id}`} className="min-w-0 flex-1">
                      <p className="font-medium">{fullName(s.child)}</p>
                      <p className="text-xs text-muted-foreground">
                        Session {formatDateUS(s.sessionDate)} · signed {s.signedAt ? formatDateTime(s.signedAt, timeZone) : ""}
                        {s.supersededAt ? " · superseded" : ""}
                      </p>
                    </Link>
                    <SessionQuickActions session={{ id: s.id, status: s.status, hasPdf: !!s.pdfKey, superseded: !!s.supersededAt }} />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
