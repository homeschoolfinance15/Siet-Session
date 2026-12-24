import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { getOrg } from "@/lib/org";
import { invoiceLayoutSchema } from "@/lib/invoice/layout";
import { PageHeader } from "@/components/layout/page-header";
import { InvoiceEditor } from "@/components/admin/settings/invoice-editor";

export const metadata = { title: "Set up invoice" };

export default async function InvoiceEditorPage({ params }: { params: Promise<{ documentId: string }> }) {
  await requireAdmin();
  const doc = await db.orgDocument.findFirst({ where: { id: (await params).documentId, kind: "INVOICE" } });
  if (!doc) notFound();
  const org = await getOrg();
  return (
    <>
      <PageHeader
        title="Set up invoice"
        back={{ href: "/admin/settings/invoice", label: "Invoice" }}
        description="Choose an item, then click on the invoice where it should be printed. Drag to move it. Leave the signature lines empty; they are signed by hand."
      />
      <InvoiceEditor id={doc.id} initialName={doc.name} initialLayout={invoiceLayoutSchema.parse(doc.layout)} inUse={org.invoiceTemplateId === doc.id} />
    </>
  );
}
