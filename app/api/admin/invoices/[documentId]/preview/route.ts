import { apiRequireAdmin, authErrorResponse } from "@/lib/auth/dal";
import { renderInvoice } from "@/lib/invoice/render";
import { sampleInvoiceInput } from "@/lib/invoice/sample";
import { loadInvoiceTemplate, pdfHeaders } from "@/lib/invoice/template";
import { getOrg } from "@/lib/org";
import { contentDisposition } from "@/lib/storage";

/** The invoice as last saved, filled in with made-up sessions. */
export async function GET(_req: Request, ctx: { params: Promise<{ documentId: string }> }) {
  try {
    await apiRequireAdmin();
    const template = await loadInvoiceTemplate((await ctx.params).documentId);
    if (!template) return new Response("Not found", { status: 404 });
    const pdf = await renderInvoice(template.pdf, template.layout, sampleInvoiceInput(await getOrg(), template.layout.rows.count));
    return new Response(Buffer.from(pdf), { headers: pdfHeaders(contentDisposition("inline", "Invoice_preview.pdf")) });
  } catch (e) {
    return authErrorResponse(e);
  }
}
