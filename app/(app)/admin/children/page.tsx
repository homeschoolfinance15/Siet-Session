import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Filter, Pencil, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireAdmin } from "@/lib/auth/dal";
import { PageHeader, EmptyState } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { ReassignChild } from "@/components/admin/reassign-child";
import { formatDateUS, fullName, mandateLabel } from "@/lib/utils";

export const metadata = { title: "All children" };

export default async function AdminChildrenPage({ searchParams }: { searchParams: Promise<{ q?: string; teacher?: string; archived?: string }> }) {
  await requireAdmin();
  const { childIdLabel } = await getOrg();
  const { q, teacher, archived } = await searchParams;
  const where: Prisma.ChildWhereInput = { archivedAt: archived === "1" ? { not: null } : null };
  if (teacher) where.teacherId = teacher;
  if (q?.trim()) {
    where.OR = [
      { firstName: { contains: q.trim(), mode: "insensitive" } },
      { lastName: { contains: q.trim(), mode: "insensitive" } },
      { nycId: { contains: q.trim() } },
    ];
  }
  const [teachers, children] = await Promise.all([
    db.user.findMany({ where: { status: "APPROVED" }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
    db.child.findMany({
      where,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: 300,
      include: {
        teacher: { select: { id: true, name: true } },
        sessions: {
          where: { archivedAt: null, supersededAt: null },
          orderBy: [{ sessionDate: "desc" }],
          take: 1,
          select: { sessionDate: true },
        },
        _count: { select: { sessions: { where: { archivedAt: null, status: "SIGNED", supersededAt: null } } } },
      },
    }),
  ]);
  const nycCounts = new Map<string, number>();
  for (const c of children) nycCounts.set(c.nycId, (nycCounts.get(c.nycId) ?? 0) + 1);

  return (
    <>
      <PageHeader
        title="All children"
        description={`${children.length} ${archived === "1" ? "archived" : "active"} child${children.length === 1 ? "" : "ren"}`}
        actions={
          <Button asChild>
            <Link href={teacher ? `/children/new?teacher=${teacher}` : "/children/new"}>
              <Plus /> Add child
            </Link>
          </Button>
        }
      />
      <Card className="mb-4 p-4">
        <form className="grid gap-3 sm:grid-cols-4" method="get">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="c-q">Search</Label>
            <Input id="c-q" name="q" defaultValue={q} placeholder={`Name or ${childIdLabel}`} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="c-teacher">Teacher</Label>
            <NativeSelect id="c-teacher" name="teacher" defaultValue={teacher ?? ""}>
              <option value="">All teachers</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex items-end gap-2">
            <label className="flex h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="archived" value="1" defaultChecked={archived === "1"} className="size-4 accent-primary" /> Archived
            </label>
            <Button type="submit" className="ml-auto">
              <Filter /> Apply
            </Button>
          </div>
        </form>
      </Card>
      {children.length === 0 ? (
        <EmptyState title="No children match" />
      ) : (
        <ul className="flex flex-col gap-2">
          {children.map((c) => (
            <li key={c.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-sm sm:flex-row sm:items-center">
              <Link href={`/children/${c.id}`} className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-primary">{fullName(c)}</span>
                  {(nycCounts.get(c.nycId) ?? 0) > 1 && <Badge variant="draft">Duplicate {childIdLabel}</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">
                  {childIdLabel} {c.nycId} · DOB {formatDateUS(c.dob)} · {c.site || "No site"} · {mandateLabel(c)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Teacher: {c.teacher.name} · {c._count.sessions} signed note{c._count.sessions === 1 ? "" : "s"}
                  {c.sessions[0] ? ` · last session ${formatDateUS(c.sessions[0].sessionDate)}` : ""}
                </p>
              </Link>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/admin/sessions?child=${c.id}`}>Sessions</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/children/${c.id}?tab=details`}>
                    <Pencil /> Details &amp; goals
                  </Link>
                </Button>
                <ReassignChild childId={c.id} childName={fullName(c)} currentTeacherId={c.teacher.id} teachers={teachers} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
