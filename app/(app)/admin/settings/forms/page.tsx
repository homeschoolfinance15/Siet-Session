import { FileText } from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { getOrg } from "@/lib/org";
import { storageDriverName } from "@/lib/storage";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { AddFormCard, FirstAttendSettings, OrgFormRow } from "@/components/admin/settings/org-forms";

export const metadata = { title: "Forms" };

export default async function OrgFormsSettingsPage() {
  await requireAdmin();
  const org = await getOrg();
  const driver = storageDriverName();
  const forms = await db.orgDocument.findMany({ where: { kind: "FORM" }, orderBy: [{ audience: "asc" }, { name: "asc" }] });
  return (
    <>
      <PageHeader title="Forms" description="Your organization's own forms and policies. Teachers find the blank copies under Forms, to open, print or download." />
      <div className="flex flex-col gap-4">
        <AddFormCard driver={driver} />
        {forms.length === 0 ? (
          <EmptyState icon={<FileText className="size-6" />} title="No forms yet">
            Add a consent form, a policy or anything else teachers need to print or sign.
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-2">
            {forms.map((f) => (
              <OrgFormRow key={f.id} driver={driver} form={{ id: f.id, name: f.name, description: f.description, audience: f.audience, collectSigned: f.collectSigned, fileName: f.fileName }} />
            ))}
          </ul>
        )}
        <FirstAttendSettings initial={{ firstAttendName: org.firstAttendName, firstAttendRule: org.firstAttendRule }} />
      </div>
    </>
  );
}
