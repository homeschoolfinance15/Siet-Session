import "server-only";
import { db } from "@/lib/db";
import { readAll, storage } from "@/lib/storage";
import { invoiceLayoutSchema, type InvoiceLayout } from "./layout";

/** An uploaded invoice with its file, ready for renderInvoice. Null when it or its file is missing. */
export async function loadInvoiceTemplate(id: string): Promise<{ pdf: Uint8Array; layout: InvoiceLayout } | null> {
  const doc = await db.orgDocument.findFirst({ where: { id, kind: "INVOICE" } });
  const layout = invoiceLayoutSchema.safeParse(doc?.layout);
  if (!doc?.storageKey || !layout.success) return null;
  const obj = await storage().get(doc.storageKey);
  return obj ? { pdf: await readAll(obj.stream), layout: layout.data } : null;
}

export const pdfHeaders = (disposition: string) => ({
  "Content-Type": "application/pdf",
  "Content-Disposition": disposition,
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
});
