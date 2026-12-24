import { requireApproved } from "@/lib/auth/dal";
import { getChildOr404 } from "@/lib/authz";
import { updateChildAction } from "@/lib/actions/children";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ChildForm } from "@/components/children/child-form";
import { ArchiveChildButton } from "@/components/children/archive-child-button";
import { fullName, toISODate } from "@/lib/utils";

export const metadata = { title: "Edit child" };

export default async function EditChildPage({ params }: { params: Promise<{ childId: string }> }) {
  const user = await requireApproved();
  const { childId } = await params;
  const child = await getChildOr404(user, childId);
  const action = updateChildAction.bind(null, child.id);
  return (
    <>
      <PageHeader
        title={`Edit ${fullName(child)}`}
        back={{ href: `/children/${child.id}?tab=details`, label: fullName(child) }}
        actions={<ArchiveChildButton childId={child.id} archived={!!child.archivedAt} />}
      />
      <Card>
        <CardContent className="pt-4 sm:pt-6">
          <ChildForm
            action={action}
            submitLabel="Save changes"
            cancelHref={`/children/${child.id}?tab=details`}
            initial={{
              firstName: child.firstName,
              lastName: child.lastName,
              nycId: child.nycId,
              dob: toISODate(child.dob),
              site: child.site ?? "",
              mandateFrequency: child.mandateFrequency?.toString() ?? "",
              mandateMinutes: child.mandateMinutes?.toString() ?? "",
              indirectFrequency: child.indirectFrequency?.toString() ?? "",
              indirectMinutes: child.indirectMinutes?.toString() ?? "",
              notes: child.notes ?? "",
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
