import Link from "next/link";
import type { Prisma, UserStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireAdmin } from "@/lib/auth/dal";
import { PageHeader, EmptyState } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { UserStatusBadge } from "@/components/admin/status-badge";
import { UserActions } from "@/components/admin/user-actions";
import { Badge } from "@/components/ui/badge";
import { cn, formatDateTime } from "@/lib/utils";

export const metadata = { title: "Teachers" };

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "DISABLED", label: "Disabled" },
  { value: "REJECTED", label: "Rejected" },
];

export default async function TeachersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const me = await requireAdmin();
  const { timeZone } = await getOrg();
  const { status, q } = await searchParams;
  const where: Prisma.UserWhereInput = {};
  if (status && ["PENDING", "APPROVED", "DISABLED", "REJECTED"].includes(status)) where.status = status as UserStatus;
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }];
  const teacherForms = await db.orgDocument.findMany({ where: { kind: "FORM", audience: "TEACHER", collectSigned: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const users = await db.user.findMany({
    where,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    include: { _count: { select: { children: { where: { archivedAt: null } }, sessions: true } }, responsibilityForms: { select: { orgFormId: true } } },
    take: 200,
  });

  return (
    <>
      <PageHeader title="Teachers & users" description="Approve new teachers, disable accounts, and manage admins." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={f.value ? `/admin/teachers?status=${f.value}` : "/admin/teachers"}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm",
              (status ?? "") === f.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
            )}
          >
            {f.label}
          </Link>
        ))}
        <form className="ml-auto w-full sm:w-64">
          {status && <input type="hidden" name="status" value={status} />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Search name or email"
            aria-label="Search users"
            className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
          />
        </form>
      </div>
      {users.length === 0 ? (
        <EmptyState title="No users match this filter" />
      ) : (
        <div className="flex flex-col gap-3">
          {users.map((u) => (
            <Card key={u.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/teachers/${u.id}`} className="font-medium text-primary hover:underline">
                    {u.name}
                  </Link>
                  <UserStatusBadge status={u.status} />
                  {u.role === "ADMIN" && <Badge variant="secondary">Admin</Badge>}
                  {u.role === "TEACHER" &&
                    u.status === "APPROVED" &&
                    teacherForms
                      .filter((f) => !u.responsibilityForms.some((s) => s.orgFormId === f.id))
                      .map((f) => (
                        <Badge key={f.id} variant="muted">
                          Not signed: {f.name}
                        </Badge>
                      ))}
                </div>
                <p className="truncate text-sm text-muted-foreground">{u.email}</p>
                <p className="text-xs text-muted-foreground">
                  {u.certificationNumber ? `Cert # ${u.certificationNumber} · ` : ""}
                  {u._count.children} children · {u._count.sessions} sessions · joined {formatDateTime(u.createdAt, timeZone)}
                </p>
              </div>
              <UserActions userId={u.id} status={u.status} role={u.role} isSelf={u.id === me.id} />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
