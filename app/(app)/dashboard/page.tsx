import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, ChevronRight, FilePen, Plus, Users } from "lucide-react";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth/dal";
import { PageHeader, EmptyState } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChildCard } from "@/components/children/child-card";
import { SessionQuickActions } from "@/components/sessions/session-quick-actions";
import { formatDateTime, formatDateUS, formatTime12, fromISODate, fullName, todayISO } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

function weekBounds() {
  const today = fromISODate(todayISO());
  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { monday, sunday };
}

export default async function Dashboard() {
  const u = await requireApproved();
  if (u.role === "ADMIN") {
    const hasChildren = await db.child.count({ where: { teacherId: u.id } });
    if (!hasChildren) redirect("/admin");
  }
  const { monday, sunday } = weekBounds();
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
  const weekCounts = await db.session.groupBy({
    by: ["childId"],
    where: { teacherId: u.id, archivedAt: null, supersededAt: null, sessionDate: { gte: monday, lte: sunday } },
    _count: { _all: true },
  });
  const weekMap = new Map(weekCounts.map((w) => [w.childId, w._count._all]));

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
                const done = weekMap.get(c.id) ?? 0;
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
                        lastSessionDate: c.sessions[0]?.sessionDate ?? null,
                        draftCount: c._count.sessions,
                      }}
                    />
                    {c.mandateFrequency ? (
                      <p className={`px-1 text-xs ${done >= c.mandateFrequency ? "text-signed-fg" : "text-muted-foreground"}`}>
                        This week: {done} of {c.mandateFrequency} session{c.mandateFrequency === 1 ? "" : "s"}
                      </p>
                    ) : null}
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
                        Session {formatDateUS(s.sessionDate)} · signed {s.signedAt ? formatDateTime(s.signedAt) : ""}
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
