/**
 * Signed pull-out consents and responsibilities forms: who may upload, open and remove them,
 * against a real (separate) Postgres database: TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let currentToken: string | null = null;
vi.mock("@/lib/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/session")>()),
  readSessionCookie: async () => currentToken,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("signed forms (integration)", async () => {
  const { db } = await import("@/lib/db");
  const { randomToken, sha256Hex } = await import("@/lib/crypto");
  const { storage, storagePaths } = await import("@/lib/storage");
  const uploadRoute = await import("@/app/api/uploads/local/route");
  const formRoute = await import("@/app/api/files/responsibility-forms/[formId]/route");
  const docRoute = await import("@/app/api/files/documents/[documentId]/route");
  const { registerDocumentAction } = await import("@/lib/actions/children");
  const { registerResponsibilityFormAction, deleteResponsibilityFormAction } = await import("@/lib/actions/responsibility-forms");

  const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const tag = `f${Date.now()}`;
  type Key = "teacherA" | "teacherB" | "admin" | "pending";
  const tokens = {} as Record<Key, string>;
  const orgForms = {} as Record<"child" | "teacher", string>;
  const ids = {} as Record<Key | "child", string>;

  async function makeUser(key: Key, role: "ADMIN" | "TEACHER", status: "APPROVED" | "PENDING" = "APPROVED") {
    const u = await db.user.create({ data: { email: `${key}-${tag}@test.local`, passwordHash: "x", name: `${key} ${tag}`, role, status } });
    const token = randomToken(32);
    await db.authSession.create({ data: { id: sha256Hex(token), userId: u.id, expiresAt: new Date(Date.now() + 86400_000) } });
    ids[key] = u.id;
    tokens[key] = token;
  }
  const as = (key: Key | null) => {
    currentToken = key ? tokens[key] : null;
  };
  const params = <T extends object>(p: T) => ({ params: Promise.resolve(p) });
  const get = () => new Request("http://localhost/x");

  function upload(pathname: string, payload: object, contentType = "application/pdf") {
    const qs = new URLSearchParams({ pathname, payload: JSON.stringify(payload) });
    return uploadRoute.PUT(new Request(`http://localhost/api/uploads/local?${qs}`, { method: "PUT", headers: { "Content-Type": contentType }, body: "%PDF-1.4 test" }));
  }
  const uploadForm = (userId: string, contentType?: string) =>
    upload(`${storagePaths.responsibilityFormPrefix(userId)}form.pdf`, { kind: "responsibility-form", userId }, contentType);

  /** Uploads and registers a form for teacher A as the current user. */
  async function addFormForTeacherA() {
    const res = await uploadForm(ids.teacherA);
    expect(res.status).toBe(200);
    const { pathname } = await res.json();
    expect(await registerResponsibilityFormAction({ userId: ids.teacherA, orgFormId: orgForms.teacher, pathname, fileName: "signed.pdf" })).toEqual({ ok: true });
    return db.responsibilityForm.findUniqueOrThrow({ where: { storageKey: pathname } });
  }

  beforeAll(async () => {
    await makeUser("teacherA", "TEACHER");
    await makeUser("teacherB", "TEACHER");
    await makeUser("admin", "ADMIN");
    await makeUser("pending", "TEACHER", "PENDING");
    const child = await db.child.create({
      data: { teacherId: ids.teacherA, firstName: "Form", lastName: `Kid${tag}`, nycId: tag.slice(-9), dob: new Date("2021-01-01T00:00:00Z") },
    });
    ids.child = child.id;
    orgForms.child = (await db.orgDocument.create({ data: { kind: "FORM", name: `Consent ${tag}`, audience: "CHILD", collectSigned: true } })).id;
    orgForms.teacher = (await db.orgDocument.create({ data: { kind: "FORM", name: `Responsibilities ${tag}`, audience: "TEACHER", collectSigned: true } })).id;
  });
  beforeEach(() => as(null));
  afterAll(async () => {
    await db.$disconnect();
  });

  it("only lets a teacher or an admin upload that teacher's responsibilities form", async () => {
    expect((await uploadForm(ids.teacherA)).status).toBe(401);
    as("pending");
    expect((await uploadForm(ids.pending)).status).toBe(403);
    as("teacherB");
    expect((await uploadForm(ids.teacherA)).status).toBe(404);
    // Naming yourself doesn't open another teacher's folder.
    expect((await upload(`${storagePaths.responsibilityFormPrefix(ids.teacherA)}x.pdf`, { kind: "responsibility-form", userId: ids.teacherB })).status).toBe(403);
    as("teacherA");
    expect((await uploadForm(ids.teacherA, DOCX)).status).toBe(400);
    expect((await addFormForTeacherA()).uploadedById).toBe(ids.teacherA);
    as("admin");
    expect(await addFormForTeacherA()).toMatchObject({ userId: ids.teacherA, uploadedById: ids.admin });
  });

  it("won't record someone else's file or a file outside the teacher's folder", async () => {
    as("teacherA");
    const { pathname } = await (await uploadForm(ids.teacherA)).json();
    as("teacherB");
    expect(await registerResponsibilityFormAction({ userId: ids.teacherA, orgFormId: orgForms.teacher, pathname, fileName: "x.pdf" })).toMatchObject({ ok: false });
    expect(await registerResponsibilityFormAction({ userId: ids.teacherB, orgFormId: orgForms.teacher, pathname, fileName: "x.pdf" })).toMatchObject({ ok: false });
    expect(await db.responsibilityForm.count({ where: { storageKey: pathname } })).toBe(0);
  });

  it("lets only that teacher and admins open and remove the form; removing deletes the file", async () => {
    as("teacherA");
    const form = await addFormForTeacherA();
    as(null);
    expect((await formRoute.GET(get(), params({ formId: form.id }))).status).toBe(401);
    as("teacherB");
    expect((await formRoute.GET(get(), params({ formId: form.id }))).status).toBe(404);
    expect(await deleteResponsibilityFormAction(form.id)).toMatchObject({ ok: false });
    as("admin");
    expect((await formRoute.GET(get(), params({ formId: form.id }))).status).toBe(200);
    as("teacherA");
    const res = await formRoute.GET(get(), params({ formId: form.id }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.text()).toBe("%PDF-1.4 test");
    expect(await deleteResponsibilityFormAction(form.id)).toEqual({ ok: true });
    expect(await storage().head(form.storageKey)).toBeNull();
    expect((await formRoute.GET(get(), params({ formId: form.id }))).status).toBe(404);
    expect(await db.auditLog.count({ where: { action: "responsibility_form.delete", targetId: form.id } })).toBe(1);
  });

  it("stores a signed consent on the child, as a PDF or photo only", async () => {
    const consentPath = `${storagePaths.documentPrefix(ids.child)}consent.pdf`;
    const payload = { kind: "document", childId: ids.child };
    as("teacherB");
    expect((await upload(consentPath, payload)).status).toBe(404);
    as("teacherA");
    const { pathname } = await (await upload(consentPath, payload)).json();
    const r = await registerDocumentAction({ childId: ids.child, pathname, fileName: "consent.pdf", category: "OTHER", orgFormId: orgForms.child });
    expect(r).toMatchObject({ ok: true });
    as("teacherB");
    expect((await docRoute.GET(get(), params({ documentId: r.id! }))).status).toBe(404);
    as("admin");
    expect((await docRoute.GET(get(), params({ documentId: r.id! }))).status).toBe(200);

    as("teacherA");
    const word = await (await upload(consentPath, payload, DOCX)).json();
    expect(await registerDocumentAction({ childId: ids.child, pathname: word.pathname, fileName: "c.docx", category: "OTHER", orgFormId: orgForms.child })).toMatchObject({ ok: false });
    // A form for teachers isn't one that is signed for a child.
    const wrong = await (await upload(consentPath, payload)).json();
    expect(await registerDocumentAction({ childId: ids.child, pathname: wrong.pathname, fileName: "c.pdf", category: "OTHER", orgFormId: orgForms.teacher })).toMatchObject({ ok: false });
  });
});
