import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireAdmin } from "@/lib/auth/dal";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SessionStatusBadge, UserStatusBadge } from "@/components/admin/status-badge";
import { TeacherFormCards } from "@/components/profile/teacher-form-cards";
import { UserActions } from "@/components/admin/user-actions";
import { SessionQuickActions } from "@/components/sessions/session-quick-actions";
import { daysAgo, formatDateTime, formatDateUS, formatTime12, fullName, mandateLabel } from "@/lib/utils";

export const metadata = { title: "Teacher" };

export default async function TeacherDetailPage({ params }: { params: Promise<{ userId: string }> }) {
  const me = await requireAdmin();
  const org = await getOrg();
  const { userId } = await params;
  const u = await db.user.findUnique({
    where: { id: userId },
    include: {
      approvedBy: { select: { name: true } },
      children: { where: { archivedAt: null }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] },
    },
  });
  if (!u) notFound();
  const monthAgo = daysAgo(30);
  const [recent, drafts, signed30, lastLogin] = await Promise.all([
    db.session.findMany({
      where: { teacherId: u.id, archivedAt: null },
      orderBy: [{ sessionDate: "desc" }, { startTime: "desc" }],
      take: 15,
      include: { child: { select: { firstName: true, lastName: true } } },
    }),
    db.session.count({ where: { teacherId: u.id, status: "DRAFT", archivedAt: null } }),
    db.session.count({ where: { teacherId: u.id, status: "SIGNED", signedAt: { gte: monthAgo } } }),
    db.auditLog.findFirst({ where: { actorId: u.id, action: "auth.login" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/teachers", label: "Teachers" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {u.name} <UserStatusBadge status={u.status} />
            {u.role === "ADMIN" && <Badge variant="secondary">Admin</Badge>}
          </span>
        }
        description={u.email}
        actions={<UserActions userId={u.id} status={u.status} role={u.role} isSelf={u.id === me.id} />}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Cert #</dt>
              <dd>{u.certificationNumber || "—"}</dd>
              <dt className="text-muted-foreground">Title</dt>
              <dd>{u.title || "—"}</dd>
              <dt className="text-muted-foreground">Phone</dt>
              <dd>{u.phone || "—"}</dd>
              <dt className="text-muted-foreground">Joined</dt>
              <dd>{formatDateTime(u.createdAt, org.timeZone)}</dd>
              <dt className="text-muted-foreground">Approved</dt>
              <dd>{u.approvedAt ? `${formatDateTime(u.approvedAt, org.timeZone)}${u.approvedBy ? ` by ${u.approvedBy.name}` : ""}` : "—"}</dd>
              <dt className="text-muted-foreground">Last sign-in</dt>
              <dd>{lastLogin ? formatDateTime(lastLogin.createdAt, org.timeZone) : "—"}</dd>
            </dl>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-muted p-2">
                <p className="text-xl font-semibold">{u.children.length}</p>
                <p className="text-xs text-muted-foreground">children</p>
              </div>
              <Link href={`/admin/sessions?teacher=${u.id}&status=DRAFT`} className="rounded-lg bg-draft-bg p-2 hover:opacity-80">
                <p className="text-xl font-semibold text-draft-fg">{drafts}</p>
                <p className="text-xs text-muted-foreground">open drafts</p>
              </Link>
              <div className="rounded-lg bg-signed-bg p-2">
                <p className="text-xl font-semibold text-signed-fg">{signed30}</p>
                <p className="text-xs text-muted-foreground">signed (30 d)</p>
              </div>
            </div>
            <Button asChild variant="link" className="mt-2 px-0">
              <Link href={`/admin/audit?actor=${u.id}`}>View activity in audit log</Link>
            </Button>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Recent sessions</CardTitle>
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/sessions?teacher=${u.id}`}>All sessions</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sessions yet.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {recent.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 py-2">
                    <Link href={`/sessions/${s.id}`} className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">{fullName(s.child)}</span>
                        <SessionStatusBadge status={s.status} superseded={!!s.supersededAt} />
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateUS(s.sessionDate)} · {formatTime12(s.startTime)}–{formatTime12(s.endTime)}
                      </p>
                    </Link>
                    <SessionQuickActions session={{ id: s.id, status: s.status, hasPdf: !!s.pdfKey, superseded: !!s.supersededAt }} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <TeacherFormCards userId={u.id} className="lg:col-span-3" />
        <Card className="lg:col-span-3">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Children</CardTitle>
            {u.status === "APPROVED" && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/children/new?teacher=${u.id}`}>
                  <Plus /> Add child
                </Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {u.children.length === 0 ? (
              <p className="text-sm text-muted-foreground">No children assigned.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {u.children.map((c) => (
                  <li key={c.id}>
                    <Link href={`/children/${c.id}`} className="block rounded-lg border p-3 hover:bg-accent">
                      <p className="font-medium text-primary">{fullName(c)}</p>
                      <p className="text-xs text-muted-foreground">
                        {org.childIdLabel} {c.nycId} · {mandateLabel(c)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
