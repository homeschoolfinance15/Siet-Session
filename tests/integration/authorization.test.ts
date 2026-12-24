/**
 * Authorization tests against a real (separate) Postgres database: TEST_DATABASE_URL.
 * Calls route handlers and server actions directly with a chosen signed-in user.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let currentToken: string | null = null;
vi.mock("@/lib/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/session")>()),
  readSessionCookie: async () => currentToken,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("authorization (integration)", async () => {
  const { db } = await import("@/lib/db");
  const { randomToken, sha256Hex } = await import("@/lib/crypto");
  const { sampleNote } = await import("@/lib/pdf/sample");
  const pdfRoute = await import("@/app/api/sessions/[sessionId]/pdf/route");
  const draftRoute = await import("@/app/api/sessions/[sessionId]/draft/route");
  const docRoute = await import("@/app/api/files/documents/[documentId]/route");
  const serviceFormRoute = await import("@/app/api/children/[childId]/service-form/route");
  const exportRoute = await import("@/app/api/admin/export/route");
  const { signSessionAction, createAmendmentAction } = await import("@/lib/actions/signing");
  const { createShareLinkAction, revokeShareLinkAction } = await import("@/lib/actions/share");
  const { requireApproved } = await import("@/lib/auth/dal");

  const tag = `t${Date.now()}`;
  const ids = {} as Record<"teacherA" | "teacherB" | "admin" | "pending" | "child" | "draft" | "doc", string>;
  const tokens = {} as Record<"teacherA" | "teacherB" | "admin" | "pending", string>;

  async function makeUser(key: keyof typeof tokens, role: "ADMIN" | "TEACHER", status: "APPROVED" | "PENDING") {
    const u = await db.user.create({
      data: { email: `${key}-${tag}@test.local`, passwordHash: "x", name: `${key} ${tag}`, role, status, certificationNumber: "111", title: "SEIT" },
    });
    const token = randomToken(32);
    await db.authSession.create({ data: { id: sha256Hex(token), userId: u.id, expiresAt: new Date(Date.now() + 86400_000) } });
    ids[key] = u.id;
    tokens[key] = token;
  }
  const as = (key: keyof typeof tokens | null) => {
    currentToken = key ? tokens[key] : null;
  };
  const params = <T extends object>(p: T) => ({ params: Promise.resolve(p) });
  const req = (url: string, init?: RequestInit) => new Request(`http://localhost${url}`, init);
  const sigPng = `data:image/png;base64,${(await import("node:fs")).readFileSync("tests/pdf/fixtures/signature.png").toString("base64")}`;

  beforeAll(async () => {
    await makeUser("teacherA", "TEACHER", "APPROVED");
    await makeUser("teacherB", "TEACHER", "APPROVED");
    await makeUser("admin", "ADMIN", "APPROVED");
    await makeUser("pending", "TEACHER", "PENDING");
    const child = await db.child.create({
      data: { teacherId: ids.teacherA, firstName: "Ari", lastName: `Test${tag}`, nycId: tag.slice(-9), dob: new Date("2021-01-01T00:00:00Z"), mandateFrequency: 3, mandateMinutes: 60 },
    });
    ids.child = child.id;
    const s = await db.session.create({
      data: { childId: child.id, teacherId: ids.teacherA, sessionDate: new Date("2026-11-02T00:00:00Z"), startTime: "09:00", endTime: "10:00", formData: sampleNote(), aiFilledFields: [] },
    });
    ids.draft = s.id;
    const doc = await db.childDocument.create({
      data: { childId: child.id, uploadedById: ids.teacherA, storageKey: `children/${child.id}/documents/${tag}.pdf`, fileName: "iep.pdf", mimeType: "application/pdf", sizeBytes: 10, category: "IEP" },
    });
    ids.doc = doc.id;
  });
  beforeEach(() => as(null));
  afterAll(async () => {
    await db.$disconnect();
  });

  it("rejects anonymous and pending users", async () => {
    as(null);
    expect((await pdfRoute.GET(req("/x"), params({ sessionId: ids.draft }))).status).toBe(401);
    as("pending");
    expect((await pdfRoute.GET(req("/x"), params({ sessionId: ids.draft }))).status).toBe(403);
    await expect(requireApproved()).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it("hides another teacher's records (404, not 403)", async () => {
    as("teacherB");
    expect((await draftRoute.PUT(req("/x", { method: "PUT", body: JSON.stringify({ formData: sampleNote(), aiFilledFields: [] }) }), params({ sessionId: ids.draft }))).status).toBe(404);
    expect((await docRoute.GET(req("/x"), params({ documentId: ids.doc }))).status).toBe(404);
    const r = await signSessionAction(ids.draft, {
      signature: { kind: "draw", dataUrl: sigPng },
      certificationNumber: null,
      title: null,
      saveAsDefault: false,
      confirmWarnings: true,
      certify: true,
      certification: "I certify that I provided this session as recorded.",
      expectedUpdatedAt: null,
    });
    expect(r.ok).toBe(false);
  });

  it("does not let an admin sign a teacher's note, or teachers use admin export", async () => {
    as("admin");
    const r = await signSessionAction(ids.draft, {
      signature: { kind: "draw", dataUrl: sigPng },
      certificationNumber: null,
      title: null,
      saveAsDefault: false,
      confirmWarnings: true,
      certify: true,
      certification: "I certify that I provided this session as recorded.",
      expectedUpdatedAt: null,
    });
    expect(r).toMatchObject({ ok: false });
    as("teacherA");
    expect((await exportRoute.GET(req("/api/admin/export"))).status).toBe(403);
  });

  it("signs, locks, and scopes the signed PDF", async () => {
    as("teacherA");
    const r = await signSessionAction(ids.draft, {
      signature: { kind: "draw", dataUrl: sigPng },
      certificationNumber: null,
      title: null,
      saveAsDefault: false,
      confirmWarnings: true,
      certify: true,
      certification: "I certify that I provided this session as recorded.",
      expectedUpdatedAt: null,
    });
    expect(r).toMatchObject({ ok: true });
    const s = await db.session.findUniqueOrThrow({ where: { id: ids.draft } });
    expect(s.status).toBe("SIGNED");
    expect(s.pdfSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(s.pdfKey).toBe(`children/${ids.child}/sessions/2026-11-02_0900_${ids.draft}/note_v1.pdf`);

    // Locked: autosave refused, signing again refused.
    expect((await draftRoute.PUT(req("/x", { method: "PUT", body: JSON.stringify({ formData: sampleNote(), aiFilledFields: [] }) }), params({ sessionId: ids.draft }))).status).toBe(409);
    const again = await signSessionAction(ids.draft, {
      signature: { kind: "draw", dataUrl: sigPng },
      certificationNumber: null,
      title: null,
      saveAsDefault: false,
      confirmWarnings: true,
      certify: true,
      certification: "I certify that I provided this session as recorded.",
      expectedUpdatedAt: null,
    });
    expect(again).toMatchObject({ ok: false });

    const own = await pdfRoute.GET(req("/x?download=1"), params({ sessionId: ids.draft }));
    expect(own.status).toBe(200);
    expect(own.headers.get("content-disposition")).toContain(`Test${tag}_Ari_SEIT_Note_2026-11-02_0900.pdf`);
    const bytes = new Uint8Array(await own.arrayBuffer());
    expect(sha256Hex(Buffer.from(bytes))).toBe(s.pdfSha256);

    as("admin");
    expect((await pdfRoute.GET(req("/x"), params({ sessionId: ids.draft }))).status).toBe(200);
    as("teacherB");
    expect((await pdfRoute.GET(req("/x"), params({ sessionId: ids.draft }))).status).toBe(404);
  });

  it("prints the service form from signed sessions only, for the child's teacher or an admin", async () => {
    const get = (period: string) => serviceFormRoute.GET(req(`/x?period=${period}`), params({ childId: ids.child }));
    as(null);
    expect((await get("2026-11")).status).toBe(401);
    as("teacherB");
    expect((await get("2026-11")).status).toBe(404);
    for (const who of ["teacherA", "admin"] as const) {
      as(who);
      const r = await get("2026-11");
      expect(r.status).toBe(200);
      expect(r.headers.get("content-disposition")).toContain("SEIT_Service_Form_2026-11.pdf");
      expect((await get("2026-11-02")).status).toBe(200);
      expect((await get("nope")).status).toBe(400);
    }
    // A draft on its own is not enough.
    const draft = await db.session.create({
      data: { childId: ids.child, teacherId: ids.teacherA, sessionDate: new Date("2026-10-05T00:00:00Z"), startTime: "09:00", endTime: "10:00", formData: sampleNote(), aiFilledFields: [] },
    });
    expect((await get("2026-10")).status).toBe(404);
    await db.session.delete({ where: { id: draft.id } });
  });

  it("keeps share links and amendments to the owner (or admin)", async () => {
    as("teacherB");
    expect(await createShareLinkAction(ids.draft, 7)).toMatchObject({ ok: false });
    await expect(createAmendmentAction(ids.draft)).resolves.toMatchObject({ ok: false });
    as("teacherA");
    const link = await createShareLinkAction(ids.draft, 7);
    expect(link.ok).toBe(true);
    const row = await db.shareLink.findFirstOrThrow({ where: { sessionId: ids.draft } });
    as("teacherB");
    expect(await revokeShareLinkAction(row.id)).toMatchObject({ ok: false });
    as("admin");
    expect(await revokeShareLinkAction(row.id)).toMatchObject({ ok: true });
  });

  it("refuses to sign a draft that fails server-side validation", async () => {
    const empty = await db.session.create({
      data: { childId: ids.child, teacherId: ids.teacherA, sessionDate: new Date("2026-11-03T00:00:00Z"), startTime: "09:00", endTime: "10:00", formData: {}, aiFilledFields: [] },
    });
    as("teacherA");
    const r = await signSessionAction(empty.id, {
      signature: { kind: "draw", dataUrl: sigPng },
      certificationNumber: null,
      title: null,
      saveAsDefault: false,
      confirmWarnings: true,
      certify: true,
      certification: "I certify that I provided this session as recorded.",
      expectedUpdatedAt: null,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors ?? {})).toContain("child_performance_narrative");
    expect((await db.session.findUniqueOrThrow({ where: { id: empty.id } })).status).toBe("DRAFT");
  });

  it("logs a disabled user out immediately", async () => {
    await db.user.update({ where: { id: ids.teacherB }, data: { status: "DISABLED" } });
    as("teacherB");
    expect((await pdfRoute.GET(req("/x"), params({ sessionId: ids.draft }))).status).toBe(401);
    expect(await db.authSession.count({ where: { userId: ids.teacherB } })).toBe(0);
  });
});
