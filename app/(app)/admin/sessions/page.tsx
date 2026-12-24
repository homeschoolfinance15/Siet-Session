import Link from "next/link";
import { ChevronLeft, ChevronRight, FileArchive, Filter } from "lucide-react";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireAdmin } from "@/lib/auth/dal";
import { PageHeader, EmptyState } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SessionStatusBadge } from "@/components/admin/status-badge";
import { SessionQuickActions } from "@/components/sessions/session-quick-actions";
import { SESSION_STATUS_FILTERS, filterQueryString, resolveDateRange, sessionFilterWhere, type SessionFilterParams } from "@/lib/admin/session-filters";
import { formatDateTime, formatDateUS, formatTime12, fullName } from "@/lib/utils";

export const metadata = { title: "All sessions" };
const PAGE_SIZE = 50;

export default async function AdminSessionsPage({ searchParams }: { searchParams: Promise<SessionFilterParams> }) {
  await requireAdmin();
  const org = await getOrg();
  const p = await searchParams;
  const page = Math.max(1, Number(p.page) || 1);
  const where = sessionFilterWhere(p, org.timeZone);
  const range = resolveDateRange(p, org.timeZone);
  const [teachers, total, signedCount, sessions] = await Promise.all([
    db.user.findMany({ where: { sessions: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.session.count({ where }),
    db.session.count({ where: { AND: [where, { status: "SIGNED", pdfKey: { not: null } }] } }),
    db.session.findMany({
      where,
      orderBy: [{ sessionDate: "desc" }, { startTime: "desc" }, { version: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { child: { select: { id: true, firstName: true, lastName: true } }, teacher: { select: { id: true, name: true } } },
    }),
  ]);
  const childFilter = p.child ? await db.child.findUnique({ where: { id: p.child }, select: { firstName: true, lastName: true } }) : null;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (o: Partial<SessionFilterParams>) => filterQueryString({ ...p, page: undefined }, o);

  return (
    <>
      <PageHeader
        title="All sessions"
        description={`${total} session${total === 1 ? "" : "s"}${p.stale === "1" ? " · drafts older than 7 days" : ""}${range.from ? ` · ${formatDateUS(range.from)}–${range.to ? formatDateUS(range.to) : "…"}` : ""}`}
        actions={
          signedCount > 0 ? (
            <Button asChild variant="outline">
              <a href={`/api/admin/export?${qs({})}`} download>
                <FileArchive /> Export {signedCount} signed PDF{signedCount === 1 ? "" : "s"} (ZIP)
              </a>
            </Button>
          ) : undefined
        }
      />
      <Card className="mb-4 p-4">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6" method="get">
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <Label htmlFor="f-q">Child</Label>
            <Input id="f-q" name="q" defaultValue={p.q ?? (childFilter ? fullName(childFilter) : "")} placeholder={`Name or ${org.childIdLabel}`} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-teacher">Teacher</Label>
            <NativeSelect id="f-teacher" name="teacher" defaultValue={p.teacher ?? ""}>
              <option value="">All teachers</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-status">Status</Label>
            <NativeSelect id="f-status" name="status" defaultValue={p.stale === "1" ? "DRAFT" : (p.status ?? "")}>
              {SESSION_STATUS_FILTERS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-from">From</Label>
            <Input id="f-from" name="from" type="date" defaultValue={range.from ?? ""} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-to">To</Label>
            <Input id="f-to" name="to" type="date" defaultValue={range.to ?? ""} />
          </div>
          <label className="flex items-center gap-2 text-sm lg:col-span-2">
            <input type="checkbox" name="stale" value="1" defaultChecked={p.stale === "1"} className="size-4 accent-primary" /> Only drafts older than 7 days
          </label>
          <label className="flex items-center gap-2 text-sm lg:col-span-2">
            <input type="checkbox" name="archived" value="1" defaultChecked={p.archived === "1"} className="size-4 accent-primary" /> Include archived drafts
          </label>
          <div className="flex gap-2 lg:col-span-2 lg:justify-end">
            <Button type="submit">
              <Filter /> Apply
            </Button>
            <Button asChild variant="ghost">
              <Link href="/admin/sessions">Clear</Link>
            </Button>
          </div>
        </form>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="text-muted-foreground">Quick:</span>
          <Link className="text-primary hover:underline" href="/admin/sessions?range=week">This week</Link>
          <Link className="text-primary hover:underline" href="/admin/sessions?range=month">This month</Link>
          <Link className="text-primary hover:underline" href="/admin/sessions?status=DRAFT">All drafts</Link>
          <Link className="text-primary hover:underline" href="/admin/sessions?status=DRAFT&stale=1">Stale drafts</Link>
        </div>
      </Card>

      {sessions.length === 0 ? (
        <EmptyState title="No sessions match these filters" />
      ) : (
        <ul className="flex flex-col gap-2">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-xl border bg-card p-3 shadow-sm">
              <Link href={`/sessions/${s.id}`} className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{fullName(s.child)}</span>
                  <SessionStatusBadge status={s.status} superseded={!!s.supersededAt} />
                  {s.version > 1 && <span className="text-xs text-muted-foreground">v{s.version}</span>}
                  {s.archivedAt && <span className="text-xs text-muted-foreground">archived</span>}
                </div>
                <p className="text-sm text-muted-foreground">
                  {formatDateUS(s.sessionDate)} · {formatTime12(s.startTime)}–{formatTime12(s.endTime)} · {s.teacher.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {s.signedAt ? `Signed ${formatDateTime(s.signedAt, org.timeZone)}` : `Created ${formatDateTime(s.createdAt, org.timeZone)} · updated ${formatDateTime(s.updatedAt, org.timeZone)}`}
                </p>
              </Link>
              <SessionQuickActions session={{ id: s.id, status: s.status, hasPdf: !!s.pdfKey, superseded: !!s.supersededAt }} />
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between" aria-label="Pagination">
          <Button asChild variant="outline" size="sm" className={page <= 1 ? "pointer-events-none opacity-50" : ""}>
            <Link href={`/admin/sessions?${qs({ page: String(page - 1) })}`} aria-disabled={page <= 1}>
              <ChevronLeft /> Previous
            </Link>
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button asChild variant="outline" size="sm" className={page >= pages ? "pointer-events-none opacity-50" : ""}>
            <Link href={`/admin/sessions?${qs({ page: String(page + 1) })}`} aria-disabled={page >= pages}>
              Next <ChevronRight />
            </Link>
          </Button>
        </nav>
      )}
    </>
  );
}
