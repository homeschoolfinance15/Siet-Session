import { requireApproved } from "@/lib/auth/dal";
import { createChildAction } from "@/lib/actions/children";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ChildForm } from "@/components/children/child-form";

export const metadata = { title: "Add child" };

export default async function NewChildPage() {
  await requireApproved();
  return (
    <>
      <PageHeader title="Add a child" back={{ href: "/children", label: "Children" }} />
      <Card>
        <CardContent className="pt-4 sm:pt-6">
          <ChildForm action={createChildAction} submitLabel="Add child" cancelHref="/children" />
        </CardContent>
      </Card>
    </>
  );
}
