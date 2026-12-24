import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { getOrg } from "@/lib/org";
import { invoiceLayoutProblem, invoiceLayoutSchema } from "@/lib/invoice/layout";
import { storageDriverName } from "@/lib/storage";
import { PageHeader } from "@/components/layout/page-header";
import { InvoiceChoice, PreschoolCodeSettings, UploadInvoiceCard } from "@/components/admin/settings/invoice-settings";

export const metadata = { title: "Invoice" };

export default async function InvoiceSettingsPage() {
  await requireAdmin();
  const org = await getOrg();
  const docs = await db.orgDocument.findMany({ where: { kind: "INVOICE" }, orderBy: { createdAt: "asc" } });
  return (
    <>
      <PageHeader title="Invoice" description="The invoice teachers print from a child's Sessions tab, filled in from the signed sessions." />
      <div className="flex flex-col gap-4">
        <InvoiceChoice
          current={org.invoiceTemplateId}
          invoices={docs.map((d) => {
            const layout = invoiceLayoutSchema.safeParse(d.layout);
            return { id: d.id, name: d.name, fileName: d.fileName, ready: layout.success && invoiceLayoutProblem(layout.data) === null };
          })}
        />
        <UploadInvoiceCard driver={storageDriverName()} />
        <PreschoolCodeSettings code={org.preschoolCode ?? ""} />
      </div>
    </>
  );
}
