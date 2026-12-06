import { requireApproved } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { createChildAction } from "@/lib/actions/children";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ChildForm } from "@/components/children/child-form";

export const metadata = { title: "Add child" };

export default async function NewChildPage({ searchParams }: { searchParams: Promise<{ teacher?: string }> }) {
  const user = await requireApproved();
  const isAdmin = user.role === "ADMIN";
  const { teacher } = await searchParams;
  const teachers = isAdmin
    ? await db.user.findMany({
        where: { status: "APPROVED" },
        select: { id: true, name: true, role: true },
        orderBy: [{ role: "desc" }, { name: "asc" }],
      })
    : undefined;
  const back = isAdmin ? { href: "/admin/children", label: "All children" } : { href: "/children", label: "Children" };
  return (
    <>
      <PageHeader title="Add a child" back={back} />
      <Card>
        <CardContent className="pt-4 sm:pt-6">
          <ChildForm
            action={createChildAction}
            submitLabel="Add child"
            cancelHref={back.href}
            teachers={teachers}
            initial={teacher ? { teacherId: teacher } : undefined}
          />
        </CardContent>
      </Card>
    </>
  );
}
