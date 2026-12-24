import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireApproved } from "@/lib/auth/dal";
import { childScope } from "@/lib/authz";
import { PageHeader, EmptyState } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ChildCard } from "@/components/children/child-card";
import { cn } from "@/lib/utils";

export const metadata = { title: "Children" };

export default async function ChildrenPage({ searchParams }: { searchParams: Promise<{ archived?: string; q?: string }> }) {
  const user = await requireApproved();
  const { childIdLabel } = await getOrg();
  const { archived, q } = await searchParams;
  const showArchived = archived === "1";
  const children = await db.child.findMany({
    where: {
      ...childScope(user),
      ...(user.role === "ADMIN" ? { teacherId: user.id } : {}),
      archivedAt: showArchived ? { not: null } : null,
      ...(q
        ? {
            OR: [
              { firstName: { contains: q, mode: "insensitive" } },
              { lastName: { contains: q, mode: "insensitive" } },
              { nycId: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    include: {
      sessions: {
        where: { archivedAt: null, supersededAt: null },
        orderBy: [{ sessionDate: "desc" }, { startTime: "desc" }],
        take: 1,
        select: { sessionDate: true, status: true },
      },
      _count: { select: { sessions: { where: { status: "DRAFT", archivedAt: null } } } },
    },
  });

  return (
    <>
      <PageHeader
        title="Children"
        actions={
          <Button asChild>
            <Link href="/children/new">
              <Plus /> Add child
            </Link>
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link
          href="/children"
          className={cn("rounded-full border px-3 py-1.5 text-sm", !showArchived ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
        >
          Active
        </Link>
        <Link
          href="/children?archived=1"
          className={cn("rounded-full border px-3 py-1.5 text-sm", showArchived ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
        >
          Archived
        </Link>
        <form className="ml-auto w-full sm:w-64">
          {showArchived && <input type="hidden" name="archived" value="1" />}
          <input name="q" defaultValue={q} placeholder={`Search name or ${childIdLabel}`} aria-label="Search children" className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm" />
        </form>
      </div>
      {children.length === 0 ? (
        <EmptyState icon={<Users className="size-6" />} title={showArchived ? "No archived children" : "No children yet"}>
          {!showArchived && "Add a child to start logging sessions."}
        </EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {children.map((c) => (
            <ChildCard
              key={c.id}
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
          ))}
        </div>
      )}
    </>
  );
}
