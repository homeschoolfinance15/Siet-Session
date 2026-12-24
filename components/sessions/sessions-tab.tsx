import Link from "next/link";
import type { Child } from "@prisma/client";
import { CalendarDays, ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth/dal";
import { sessionScope } from "@/lib/authz";
import { getOrg } from "@/lib/org";
import { firstAttendStatus } from "@/lib/first-attend";
import { EmptyState } from "@/components/layout/page-header";
import { SessionStatusBadge } from "@/components/admin/status-badge";
import { FirstAttendCard } from "@/components/children/first-attend-card";
import { NewSessionDialog } from "./new-session-dialog";
import { SessionQuickActions } from "./session-quick-actions";
import { DeleteSessionButton } from "./delete-session-button";
import { ServiceFormCard } from "./service-form-card";
import { servicePeriodOptions } from "@/lib/service-form";
import { formatDateUS, formatTime12, fullName, toISODate } from "@/lib/utils";

export async function SessionsTab({ user, child }: { user: CurrentUser; child: Child }) {
  const sessions = await db.session.findMany({
    where: { childId: child.id, archivedAt: null, ...sessionScope(user) },
    orderBy: [{ sessionDate: "desc" }, { startTime: "desc" }, { version: "desc" }],
    select: {
      id: true,
      sessionDate: true,
      startTime: true,
      endTime: true,
      status: true,
      supersededAt: true,
      version: true,
      pdfKey: true,
      teacherId: true,
    },
  });
  const firstAttend = await firstAttendStatus(child.id);
  const { firstAttendName } = await getOrg();
  const isTeacher = child.teacherId === user.id && !child.archivedAt;
  const canCreate = isTeacher && !firstAttend.required;
  return (
    <div className="flex flex-col gap-3">
      {firstAttend.used && (
        <FirstAttendCard
          title={firstAttendName}
          childId={child.id}
          childName={fullName(child)}
          canEdit={(isTeacher || user.role === "ADMIN") && !child.archivedAt}
          required={firstAttend.required}
          suggestedDate={toISODate(firstAttend.earliestSession)}
          form={
            firstAttend.form && {
              date: toISODate(firstAttend.form.firstSessionDate),
              submittedBy: firstAttend.form.submittedBy?.name ?? null,
              submittedAt: firstAttend.form.createdAt.toISOString(),
            }
          }
        />
      )}
      {canCreate && (
        <div className="flex justify-end">
          <NewSessionDialog childId={child.id} childName={fullName(child)} defaultSite={child.site ?? ""} mandateMinutes={child.mandateMinutes} />
        </div>
      )}
      <ServiceFormCard childId={child.id} options={servicePeriodOptions(sessions)} />
      {sessions.length === 0 ? (
        <EmptyState icon={<CalendarDays className="size-6" />} title="No sessions yet">
          {canCreate ? "Tap “New session” after you see the child." : isTeacher ? `Submit the form above (${firstAttendName}) to start session notes.` : null}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-xl border bg-card p-3 shadow-sm">
              <Link href={`/sessions/${s.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{formatDateUS(s.sessionDate)}</span>
                    <SessionStatusBadge status={s.status} superseded={!!s.supersededAt} />
                    {s.version > 1 && <span className="text-xs text-muted-foreground">v{s.version}</span>}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {formatTime12(s.startTime)} – {formatTime12(s.endTime)}
                  </p>
                </div>
              </Link>
              <SessionQuickActions session={{ id: s.id, status: s.status, hasPdf: !!s.pdfKey, superseded: !!s.supersededAt }} />
              {(s.teacherId === user.id || user.role === "ADMIN") && (
                <DeleteSessionButton sessionId={s.id} childId={child.id} signed={s.status === "SIGNED"} compact when={formatDateUS(s.sessionDate)} />
              )}
              <Link href={`/sessions/${s.id}`} aria-label="Open session" className="text-muted-foreground">
                <ChevronRight className="size-5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
