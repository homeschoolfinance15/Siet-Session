/**
 * Who may delete what, against a real (separate) Postgres database: TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let currentToken: string | null = null;
vi.mock("@/lib/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/session")>()),
  readSessionCookie: async () => currentToken,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("deleting sessions, children and documents (integration)", async () => {
  const { db } = await import("@/lib/db");
  const { randomToken, sha256Hex } = await import("@/lib/crypto");
  const { sampleNote } = await import("@/lib/pdf/sample");
  const { signSessionAction } = await import("@/lib/actions/signing");
  const { deleteSessionAction, deleteChildAction, updateDocumentAction } = await import("@/lib/actions/delete");
  const { storage } = await import("@/lib/storage");

  const tag = `d${Date.now()}`;
  const tokens = {} as Record<"teacherA" | "teacherB" | "admin", string>;
  const ids = {} as Record<"teacherA" | "teacherB" | "admin" | "child", string>;
  const sigPng = `data:image/png;base64,${(await import("node:fs")).readFileSync("tests/pdf/fixtures/signature.png").toString("base64")}`;

  async function makeUser(key: keyof typeof tokens, role: "ADMIN" | "TEACHER") {
    const u = await db.user.create({
      data: { email: `${key}-${tag}@test.local`, passwordHash: "x", name: `${key} ${tag}`, role, status: "APPROVED", certificationNumber: "1", title: "SEIT" },
    });
    const token = randomToken(32);
    await db.authSession.create({ data: { id: sha256Hex(token), userId: u.id, expiresAt: new Date(Date.now() + 86400_000) } });
    ids[key] = u.id;
    tokens[key] = token;
  }
  const as = (key: keyof typeof tokens | null) => {
    currentToken = key ? tokens[key] : null;
  };
  async function draft(childId = ids.child, teacherId = ids.teacherA, startTime = "09:00") {
    return db.session.create({
      data: { childId, teacherId, sessionDate: new Date("2026-11-03T00:00:00Z"), startTime, endTime: `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, "0")}:00`, formData: sampleNote(), aiFilledFields: [] },
    });
  }
  async function signed(startTime: string) {
    const s = await draft(ids.child, ids.teacherA, startTime);
    as("teacherA");
    const r = await signSessionAction(s.id, {
      signature: { kind: "draw", dataUrl: sigPng },
      certificationNumber: null,
      title: null,
      saveAsDefault: false,
      confirmWarnings: true,
      certify: true,
      certification: "I certify that I provided this session as recorded.",
      expectedUpdatedAt: null,
    });
    if (!r.ok) throw new Error(`sign failed: ${JSON.stringify(r)}`);
    return db.session.findUniqueOrThrow({ where: { id: s.id } });
  }

  beforeAll(async () => {
    await makeUser("teacherA", "TEACHER");
    await makeUser("teacherB", "TEACHER");
    await makeUser("admin", "ADMIN");
    const child = await db.child.create({
      data: { teacherId: ids.teacherA, firstName: "Del", lastName: `Kid${tag}`, nycId: tag.slice(-9), dob: new Date("2021-01-01T00:00:00Z"), mandateFrequency: 3, mandateMinutes: 60 },
    });
    ids.child = child.id;
  });
  beforeEach(() => as(null));
  afterAll(async () => {
    await db.$disconnect();
  });

  it("lets only the owner or an admin delete a draft", async () => {
    const s = await draft();
    as("teacherB");
    expect(await deleteSessionAction(s.id)).toMatchObject({ ok: false });
    as("teacherA");
    expect(await deleteSessionAction(s.id)).toMatchObject({ ok: true });
    expect(await db.session.findUnique({ where: { id: s.id } })).toBeNull();
    expect(await db.auditLog.count({ where: { action: "session.delete", targetId: s.id } })).toBe(1);

    const s2 = await draft();
    as("admin");
    expect(await deleteSessionAction(s2.id)).toMatchObject({ ok: true });
  });

  it("lets the owner delete a signed note with DELETE typed, never another teacher; files are removed", async () => {
    const own = await signed("14:00");
    as("teacherB");
    expect(await deleteSessionAction(own.id, "DELETE")).toMatchObject({ ok: false });
    as("teacherA");
    expect(await deleteSessionAction(own.id)).toMatchObject({ ok: false });
    expect(await deleteSessionAction(own.id, "DELETE")).toMatchObject({ ok: true });
    expect(await storage().head(own.pdfKey!)).toBeNull();

    const s = await signed("11:00");
    expect(await storage().head(s.pdfKey!)).not.toBeNull();
    as("admin");
    expect(await deleteSessionAction(s.id)).toMatchObject({ ok: false });
    expect(await deleteSessionAction(s.id, "delete please")).toMatchObject({ ok: false });
    expect(await deleteSessionAction(s.id, "DELETE")).toMatchObject({ ok: true });
    expect(await db.session.findUnique({ where: { id: s.id } })).toBeNull();
    expect(await storage().head(s.pdfKey!)).toBeNull();
  });

  it("protects amendment chains and restores the original when an amendment is deleted", async () => {
    const v1 = await signed("12:00");
    const v2 = await db.session.create({
      data: {
        childId: ids.child,
        teacherId: ids.teacherA,
        sessionDate: v1.sessionDate,
        startTime: v1.startTime,
        endTime: v1.endTime,
        formData: sampleNote(),
        aiFilledFields: [],
        version: 2,
        supersedesId: v1.id,
        status: "SIGNED",
        signedAt: new Date(),
      },
    });
    await db.session.update({ where: { id: v1.id }, data: { supersededAt: new Date() } });
    as("admin");
    const r = await deleteSessionAction(v1.id, "DELETE");
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.error).toMatch(/newer version \(v2\)/);
    expect(await deleteSessionAction(v2.id, "DELETE")).toMatchObject({ ok: true });
    expect((await db.session.findUniqueOrThrow({ where: { id: v1.id } })).supersededAt).toBeNull();
  });

  it("lets owners edit document labels, not other teachers", async () => {
    const doc = await db.childDocument.create({
      data: { childId: ids.child, uploadedById: ids.teacherA, storageKey: `children/${ids.child}/documents/${tag}.pdf`, fileName: "iep.pdf", mimeType: "application/pdf", sizeBytes: 10, category: "OTHER" },
    });
    as("teacherB");
    expect(await updateDocumentAction(doc.id, { label: "Hacked", category: "IEP" })).toMatchObject({ ok: false });
    as("teacherA");
    expect(await updateDocumentAction(doc.id, { label: "IEP 2026", category: "IEP" })).toMatchObject({ ok: true });
    expect(await db.childDocument.findUniqueOrThrow({ where: { id: doc.id } })).toMatchObject({ label: "IEP 2026", category: "IEP" });
  });

  it("deletes a child only with the exact name; teachers can't when notes are signed", async () => {
    await signed("13:00");
    await draft();
    await db.childGoal.create({ data: { childId: ids.child, area: "cognitive", text: "Sorts by color" } });
    as("teacherB");
    expect(await deleteChildAction(ids.child, `Del Kid${tag}`)).toMatchObject({ ok: false });
    as("teacherA");
    const t = await deleteChildAction(ids.child, `Del Kid${tag}`);
    expect(t).toMatchObject({ ok: false });
    if (!t.ok) expect(t.error).toMatch(/Only an admin/);
    as("admin");
    expect(await deleteChildAction(ids.child, "Del Kid")).toMatchObject({ ok: false });
    expect(await deleteChildAction(ids.child, `  del   kid${tag} `)).toMatchObject({ ok: true });
    expect(await db.child.findUnique({ where: { id: ids.child } })).toBeNull();
    expect(await db.session.count({ where: { childId: ids.child } })).toBe(0);
    expect(await db.childGoal.count({ where: { childId: ids.child } })).toBe(0);
    expect(await db.childDocument.count({ where: { childId: ids.child } })).toBe(0);
  });
});
