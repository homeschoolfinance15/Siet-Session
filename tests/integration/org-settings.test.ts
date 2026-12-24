/**
 * Organization settings: who may change them, uploaded forms and invoices, and what teachers then get.
 * Needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let currentToken: string | null = null;
vi.mock("@/lib/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/session")>()),
  readSessionCookie: async () => currentToken,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("organization settings (integration)", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const { db } = await import("@/lib/db");
  const { randomToken, sha256Hex } = await import("@/lib/crypto");
  const { storage, storagePaths } = await import("@/lib/storage");
  const { getOrg } = await import("@/lib/org");
  const { sampleNote } = await import("@/lib/pdf/sample");
  const uploadRoute = await import("@/app/api/uploads/local/route");
  const fileRoute = await import("@/app/api/files/org-documents/[documentId]/route");
  const previewRoute = await import("@/app/api/admin/invoices/[documentId]/preview/route");
  const invoiceRoute = await import("@/app/api/children/[childId]/service-form/route");
  const settings = await import("@/lib/actions/settings");
  const docs = await import("@/lib/actions/org-documents");

  const tag = `o${Date.now()}`;
  type Key = "teacher" | "admin";
  const tokens = {} as Record<Key, string>;
  const ids = {} as Record<Key | "child", string>;
  const as = (key: Key | null) => {
    currentToken = key ? tokens[key] : null;
  };
  const params = <T extends object>(p: T) => ({ params: Promise.resolve(p) });
  const get = (qs = "") => new Request(`http://localhost/x${qs}`);
  const upload = (body: BodyInit, name = "file.pdf", contentType = "application/pdf") =>
    uploadRoute.PUT(
      new Request(`http://localhost/api/uploads/local?${new URLSearchParams({ pathname: `${storagePaths.orgDocumentPrefix}${name}`, payload: JSON.stringify({ kind: "org-document" }) })}`, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body,
      }),
    );
  const uploaded = async (body: BodyInit) => ({ ...((await (await upload(body)).json()) as { pathname: string }), fileName: "Our file.pdf" });
  const blankPdf = async () => {
    const d = await PDFDocument.create();
    d.addPage([600, 800]);
    return Buffer.from(await d.save());
  };
  const form = { name: `Policy ${tag}`, description: "", audience: "GENERAL" as const, collectSigned: false };

  beforeAll(async () => {
    for (const [key, role] of [["teacher", "TEACHER"], ["admin", "ADMIN"]] as const) {
      const u = await db.user.create({ data: { email: `${key}-${tag}@test.local`, passwordHash: "x", name: `${key} ${tag}`, role, status: "APPROVED" } });
      const token = randomToken(32);
      await db.authSession.create({ data: { id: sha256Hex(token), userId: u.id, expiresAt: new Date(Date.now() + 86400_000) } });
      ids[key] = u.id;
      tokens[key] = token;
    }
    const child = await db.child.create({ data: { teacherId: ids.teacher, firstName: "Org", lastName: `Kid${tag}`, nycId: tag.slice(-9), dob: new Date("2021-01-01T00:00:00Z") } });
    ids.child = child.id;
    await db.session.create({
      data: { childId: child.id, teacherId: ids.teacher, sessionDate: new Date("2026-11-03T00:00:00Z"), startTime: "09:00", endTime: "10:00", formData: sampleNote(), status: "SIGNED", signedAt: new Date() },
    });
  });
  beforeEach(() => as(null));
  afterAll(async () => {
    // Other test files share this database and expect the standard invoice.
    await db.appSettings.updateMany({ data: { invoiceTemplateId: null } });
    await db.$disconnect();
  });

  it("only lets admins upload files and change settings", async () => {
    as("teacher");
    expect((await upload("x")).status).toBe(404);
    await expect(docs.saveOrgFormAction(null, form, null)).rejects.toThrow("NEXT_REDIRECT");
    await expect(docs.chooseInvoiceAction(null)).rejects.toThrow("NEXT_REDIRECT");
    await expect(settings.saveLogoAction(null)).rejects.toThrow("NEXT_REDIRECT");
    as("admin");
    expect((await upload("x")).status).toBe(200);
  });

  it("checks names, colors and logos", async () => {
    as("admin");
    const org = await getOrg();
    const values = { orgName: org.name || "Test Org", orgAddress: org.address, appName: org.appName, mailFromName: "", childIdLabel: org.childIdLabel, staffTerm: org.staffTerm, timeZone: "America/New_York" as const };
    expect(await settings.saveOrgAction({ ...values, orgName: "" })).toMatchObject({ ok: false });
    expect(await settings.saveOrgAction({ ...values, timeZone: "Mars/Base" as "America/New_York" })).toMatchObject({ ok: false });
    expect(await settings.saveOrgAction(values)).toMatchObject({ ok: true });
    expect(await settings.saveBrandColorAction("#ffee88")).toMatchObject({ ok: false });
    expect(await settings.saveBrandColorAction("red;}")).toMatchObject({ ok: false });
    expect(await settings.saveLogoAction("data:image/svg+xml;base64,PHN2Zz4=")).toMatchObject({ ok: false });
  });

  it("gives teachers the blank forms, and never the invoice file", async () => {
    as("admin");
    expect(await docs.saveOrgFormAction(null, form, null)).toMatchObject({ ok: false }); // no file, no signed copy
    expect(await docs.saveOrgFormAction(null, form, await uploaded("%PDF-1.4 policy"))).toEqual({ ok: true });
    const doc = await db.orgDocument.findFirstOrThrow({ where: { name: form.name } });
    expect(await docs.addInvoiceAction(await uploaded(await blankPdf()))).toMatchObject({ ok: true });
    const invoice = await db.orgDocument.findFirstOrThrow({ where: { kind: "INVOICE", uploadedById: ids.admin } });

    as(null);
    expect((await fileRoute.GET(get(), params({ documentId: doc.id }))).status).toBe(401);
    as("teacher");
    expect(await (await fileRoute.GET(get(), params({ documentId: doc.id }))).text()).toBe("%PDF-1.4 policy");
    expect((await fileRoute.GET(get(), params({ documentId: invoice.id }))).status).toBe(404);
    expect((await previewRoute.GET(get(), params({ documentId: invoice.id }))).status).toBe(403);

    // Replacing the file removes the old one.
    as("admin");
    expect(await docs.saveOrgFormAction(doc.id, form, await uploaded("%PDF-1.4 new"))).toEqual({ ok: true });
    expect(await storage().head(doc.storageKey!)).toBeNull();
    expect(await docs.deleteOrgDocumentAction(doc.id)).toEqual({ ok: true });
  });

  it("keeps a form that has signed copies", async () => {
    as("admin");
    const name = `Signed ${tag}`;
    expect(await docs.saveOrgFormAction(null, { ...form, name, audience: "CHILD", collectSigned: true }, null)).toEqual({ ok: true });
    const doc = await db.orgDocument.findFirstOrThrow({ where: { name } });
    await db.childDocument.create({
      data: { childId: ids.child, uploadedById: ids.teacher, category: "OTHER", orgFormId: doc.id, fileName: "s.pdf", mimeType: "application/pdf", sizeBytes: 1, storageKey: `k-${tag}` },
    });
    expect(await docs.deleteOrgDocumentAction(doc.id)).toMatchObject({ ok: false, error: expect.stringContaining("1 signed copy is on file") });
    expect(await docs.saveOrgFormAction(doc.id, { ...form, name, audience: "TEACHER", collectSigned: true }, null)).toMatchObject({ ok: false });
  });

  it("prints the organization's own invoice once it is set up and chosen", async () => {
    as("admin");
    const added = await docs.addInvoiceAction(await uploaded(await blankPdf()));
    if (!added.ok) throw new Error(added.error);
    expect(await docs.chooseInvoiceAction(added.id)).toMatchObject({ ok: false }); // nothing placed yet
    const items = [{ id: "a", key: "date" as const, page: 0, x: 50, y: 100, w: 100, size: 10, align: "left" as const }];
    expect(await docs.saveInvoiceLayoutAction(added.id, { name: "Our invoice", layout: { rows: { count: 5, pitch: 20 }, items } })).toEqual({ ok: true });
    expect((await previewRoute.GET(get(), params({ documentId: added.id }))).status).toBe(200);

    const print = async () => (await invoiceRoute.GET(get("?period=2026-11"), params({ childId: ids.child }))).headers.get("content-disposition");
    as("teacher");
    expect(await print()).toContain("_SEIT_Service_Form_");
    as("admin");
    expect(await docs.chooseInvoiceAction(added.id)).toEqual({ ok: true });
    as("teacher");
    expect(await print()).toContain("_Invoice_2026-11");

    // While teachers print it, it can't be deleted or left without sessions.
    as("admin");
    expect(await docs.deleteOrgDocumentAction(added.id)).toMatchObject({ ok: false });
    expect(await docs.saveInvoiceLayoutAction(added.id, { name: "Our invoice", layout: { rows: { count: 5, pitch: 20 }, items: [] } })).toMatchObject({ ok: false });
    expect(await docs.chooseInvoiceAction(null)).toEqual({ ok: true });
    expect(await docs.deleteOrgDocumentAction(added.id)).toEqual({ ok: true });
  });
});
