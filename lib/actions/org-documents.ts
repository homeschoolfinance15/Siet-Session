"use server";

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { invoiceLayoutInputSchema, invoiceLayoutProblem, invoiceLayoutSchema, type InvoiceLayout } from "@/lib/invoice/layout";
import { InvoiceFileError, normalizeInvoicePdf } from "@/lib/invoice/normalize";
import { DOCUMENT_CONTENT_TYPES, DOCUMENT_MAX_BYTES, readAll, storage, storagePaths } from "@/lib/storage";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Printed invoices go through the server, which can send about 4 MB. */
const INVOICE_MAX_BYTES = 3 * 1024 * 1024;

const uploadedSchema = z.object({
  pathname: z
    .string()
    .max(500)
    .refine((p) => p.startsWith(storagePaths.orgDocumentPrefix) && !p.includes("..")),
  fileName: z.string().trim().min(1).max(255),
});
const detailsSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(120),
  description: z
    .string()
    .trim()
    .max(300)
    .transform((s) => s || null),
  audience: z.enum(["CHILD", "TEACHER", "GENERAL"]),
  /** Ask for a signed copy per child or per teacher */
  collectSigned: z.boolean(),
});

const issue = (e: z.ZodError) => e.issues[0]?.message ?? "Check what you entered.";

function revalidate() {
  revalidatePath("/admin/settings", "layout");
  revalidatePath("/forms");
}

const deleteStored = (key: string) =>
  storage()
    .delete(key)
    .catch((e) => console.error("[storage] delete failed", e));

/** Checks a file the browser just uploaded; deletes it when it can't be used. */
async function checkUpload(pathname: string, allowed: string[], maxBytes: number, message: string): Promise<Result<{ size: number; contentType: string }>> {
  // A file that is already on record must never be deleted or registered a second time.
  if (await db.orgDocument.findUnique({ where: { storageKey: pathname }, select: { id: true } })) return { ok: false, error: "This file was already added." };
  const st = storage();
  const info = await st.head(pathname);
  if (!info) return { ok: false, error: "Upload not found. Please try again." };
  const contentType = info.contentType.split(";")[0]!.trim().toLowerCase();
  if (info.size > maxBytes || !allowed.includes(contentType)) {
    await st.delete(pathname).catch(() => {});
    return { ok: false, error: message };
  }
  return { ok: true, size: info.size, contentType };
}

const fileOf = (r: { size: number; contentType: string }, f: z.output<typeof uploadedSchema>) => ({
  fileName: f.fileName,
  mimeType: r.contentType,
  sizeBytes: r.size,
  storageKey: f.pathname,
});

/**
 * Adds a form, or changes one when `id` is given. `file` is the blank copy the browser just uploaded;
 * it replaces the current one, and is left out to keep it.
 */
export async function saveOrgFormAction(
  id: string | null,
  input: z.input<typeof detailsSchema>,
  file: z.input<typeof uploadedSchema> | null,
): Promise<Result> {
  const admin = await requireAdmin();
  const details = detailsSchema.safeParse(input);
  if (!details.success) return { ok: false, error: issue(details.error) };
  const data = { ...details.data, collectSigned: details.data.collectSigned && details.data.audience !== "GENERAL" };

  const before = id
    ? await db.orgDocument.findFirst({ where: { id: String(id), kind: "FORM" }, include: { _count: { select: { signedForChildren: true, signedByTeachers: true } } } })
    : null;
  if (id && !before) return { ok: false, error: "Form not found." };
  if (before && data.audience !== before.audience && before._count.signedForChildren + before._count.signedByTeachers > 0) {
    return { ok: false, error: "Signed copies are already on file for this form, so who it's for can't change. Add a new form instead." };
  }
  if (!file && !before?.storageKey && !data.collectSigned) return { ok: false, error: "Choose a file, or ask for signed copies." };

  let blank = {};
  if (file) {
    const f = uploadedSchema.safeParse(file);
    if (!f.success) return { ok: false, error: "Invalid upload" };
    const up = await checkUpload(f.data.pathname, DOCUMENT_CONTENT_TYPES, DOCUMENT_MAX_BYTES, "Upload a PDF, photo or Word document, up to 20 MB.");
    if (!up.ok) return up;
    blank = fileOf(up, f.data);
  }
  const doc = before
    ? await db.orgDocument.update({ where: { id: before.id }, data: { ...data, ...blank } })
    : await db.orgDocument.create({ data: { kind: "FORM", ...data, ...blank, uploadedById: admin.id } });
  if (file && before?.storageKey) await deleteStored(before.storageKey);
  await audit({
    actorId: admin.id,
    action: before ? "org_document.update" : "org_document.upload",
    targetType: "OrgDocument",
    targetId: doc.id,
    metadata: { kind: "FORM", ...data, newFile: !!file },
  });
  revalidate();
  return { ok: true };
}

const firstAttendSettingsSchema = z.object({
  firstAttendName: z.string().trim().min(2, "Enter a name for the form.").max(60),
  firstAttendRule: z.enum(["REQUIRED", "REMINDER", "OFF"]),
});

export async function saveFirstAttendSettingsAction(input: z.input<typeof firstAttendSettingsSchema>): Promise<Result> {
  const admin = await requireAdmin();
  const p = firstAttendSettingsSchema.safeParse(input);
  if (!p.success) return { ok: false, error: issue(p.error) };
  await db.appSettings.update({ where: { id: "singleton" }, data: p.data });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "firstAttend", ...p.data } });
  revalidate();
  return { ok: true };
}

export async function deleteOrgDocumentAction(id: string): Promise<Result> {
  const admin = await requireAdmin();
  const doc = await db.orgDocument.findUnique({ where: { id: String(id) }, include: { usedAsInvoice: { select: { id: true } }, _count: { select: { signedForChildren: true, signedByTeachers: true } } } });
  if (!doc) return { ok: false, error: "Not found." };
  if (doc.usedAsInvoice) return { ok: false, error: "This invoice is in use. Choose another one first." };
  const signed = doc._count.signedForChildren + doc._count.signedByTeachers;
  if (signed > 0) {
    return { ok: false, error: `${signed} signed ${signed === 1 ? "copy is" : "copies are"} on file for this form, so it can't be deleted. To stop using it, edit it and turn off signed copies.` };
  }
  await db.orgDocument.delete({ where: { id: doc.id } });
  if (doc.storageKey) await deleteStored(doc.storageKey);
  await audit({ actorId: admin.id, action: "org_document.delete", targetType: "OrgDocument", targetId: doc.id, metadata: { kind: doc.kind, name: doc.name } });
  revalidate();
  return { ok: true };
}

/** Records an uploaded invoice. It isn't used until its items are placed and it is switched on. */
export async function addInvoiceAction(input: z.input<typeof uploadedSchema>): Promise<Result<{ id: string }>> {
  const admin = await requireAdmin();
  const file = uploadedSchema.safeParse(input);
  if (!file.success) return { ok: false, error: "Invalid upload" };
  const { pathname, fileName } = file.data;
  const up = await checkUpload(pathname, ["application/pdf"], INVOICE_MAX_BYTES, "Upload the invoice as a PDF, up to 3 MB.");
  if (!up.ok) return up;

  const st = storage();
  const obj = await st.get(pathname);
  if (!obj) return { ok: false, error: "Upload not found. Please try again." };
  const original = await readAll(obj.stream);
  await st.delete(pathname).catch(() => {});
  let prepared: Awaited<ReturnType<typeof normalizeInvoicePdf>>;
  try {
    prepared = await normalizeInvoicePdf(original);
  } catch (e) {
    if (e instanceof InvoiceFileError) return { ok: false, error: e.message };
    console.error("[invoice] can't prepare the file", e);
    return { ok: false, error: "This PDF couldn't be used. Open it, choose Print → Save as PDF, and upload the new file." };
  }
  if (prepared.pdf.length > INVOICE_MAX_BYTES) return { ok: false, error: "This PDF is too large. Save a smaller version, up to 3 MB." };
  const storageKey = `${storagePaths.orgDocumentPrefix}invoice-${randomUUID()}.pdf`;
  await st.put(storageKey, prepared.pdf, { contentType: "application/pdf" });
  const layout: InvoiceLayout = { pages: prepared.pages, boxes: prepared.boxes, rows: { count: 10, pitch: 24 }, items: [] };
  const doc = await db.orgDocument.create({
    data: {
      kind: "INVOICE",
      name: fileName.replace(/\.pdf$/i, "").slice(0, 120) || "Invoice",
      fileName,
      mimeType: "application/pdf",
      sizeBytes: prepared.pdf.length,
      storageKey,
      layout: layout as Prisma.InputJsonValue,
      uploadedById: admin.id,
    },
  });
  await audit({ actorId: admin.id, action: "org_document.upload", targetType: "OrgDocument", targetId: doc.id, metadata: { kind: "INVOICE", name: doc.name } });
  revalidate();
  return { ok: true, id: doc.id };
}

export async function saveInvoiceLayoutAction(id: string, input: { name: string; layout: z.input<typeof invoiceLayoutInputSchema> }): Promise<Result> {
  const admin = await requireAdmin();
  const doc = await db.orgDocument.findFirst({ where: { id: String(id), kind: "INVOICE" }, include: { usedAsInvoice: { select: { id: true } } } });
  if (!doc) return { ok: false, error: "Invoice not found." };
  const name = z.string().trim().min(2, "Enter a name for the invoice.").max(120).safeParse(input?.name);
  if (!name.success) return { ok: false, error: issue(name.error) };
  const parsed = invoiceLayoutInputSchema.safeParse(input.layout);
  if (!parsed.success) return { ok: false, error: "Some positions aren't valid. Check the number of lines and the space between them." };
  const layout: InvoiceLayout = { ...invoiceLayoutSchema.parse(doc.layout), ...parsed.data };
  // Unfinished work can be saved, except on the invoice teachers are printing.
  const problem = doc.usedAsInvoice ? invoiceLayoutProblem(layout) : null;
  if (problem) return { ok: false, error: `${problem} Teachers are using this invoice, so nothing was saved.` };
  await db.orgDocument.update({ where: { id: doc.id }, data: { name: name.data, layout: layout as Prisma.InputJsonValue } });
  await audit({ actorId: admin.id, action: "org_document.update", targetType: "OrgDocument", targetId: doc.id, metadata: { name: name.data, items: layout.items.length } });
  revalidate();
  return { ok: true };
}

/** Chooses the invoice everyone prints. null is the standard DOE SEIT Service Form. */
export async function chooseInvoiceAction(id: string | null): Promise<Result> {
  const admin = await requireAdmin();
  if (id !== null) {
    const doc = await db.orgDocument.findFirst({ where: { id: String(id), kind: "INVOICE" } });
    if (!doc) return { ok: false, error: "Invoice not found." };
    const problem = invoiceLayoutProblem(invoiceLayoutSchema.parse(doc.layout));
    if (problem) return { ok: false, error: problem };
  }
  await db.appSettings.update({ where: { id: "singleton" }, data: { invoiceTemplateId: id } });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "invoice", invoiceTemplateId: id } });
  revalidate();
  return { ok: true };
}
