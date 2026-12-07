/**
 * Session narrative: who can build/save/delete it, and that it never touches the note itself.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let currentToken: string | null = null;
vi.mock("@/lib/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/session")>()),
  readSessionCookie: async () => currentToken,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("session narrative (integration)", async () => {
  const { db } = await import("@/lib/db");
  const { randomToken, sha256Hex } = await import("@/lib/crypto");
  const { sampleNote } = await import("@/lib/pdf/sample");
  const { buildSessionNarrativeAction, saveSessionNarrativeAction, deleteSessionNarrativeAction } = await import("@/lib/actions/narrative");
  const { deleteSessionAction } = await import("@/lib/actions/delete");

  const tag = `n${Date.now()}`;
  const tokens = {} as Record<"teacherA" | "teacherB" | "admin", string>;
  const ids = {} as Record<"teacherA" | "teacherB" | "admin" | "child" | "session", string>;
  async function makeUser(key: keyof typeof tokens, role: "ADMIN" | "TEACHER") {
    const u = await db.user.create({ data: { email: `${key}-${tag}@test.local`, passwordHash: "x", name: `${key} ${tag}`, role, status: "APPROVED" } });
    const token = randomToken(32);
    await db.authSession.create({ data: { id: sha256Hex(token), userId: u.id, expiresAt: new Date(Date.now() + 86400_000) } });
    ids[key] = u.id;
    tokens[key] = token;
  }
  const as = (key: keyof typeof tokens | null) => {
    currentToken = key ? tokens[key] : null;
  };

  beforeAll(async () => {
    await makeUser("teacherA", "TEACHER");
    await makeUser("teacherB", "TEACHER");
    await makeUser("admin", "ADMIN");
    const child = await db.child.create({
      data: { teacherId: ids.teacherA, firstName: "Nia", lastName: `N${tag}`, nycId: tag.slice(-9), dob: new Date("2021-01-01T00:00:00Z") },
    });
    ids.child = child.id;
    const s = await db.session.create({
      data: { childId: child.id, teacherId: ids.teacherA, sessionDate: new Date("2026-11-04T00:00:00Z"), startTime: "09:00", endTime: "09:45", formData: sampleNote(), aiFilledFields: [] },
    });
    ids.session = s.id;
  });
  beforeEach(() => as(null));
  afterAll(async () => {
    await db.$disconnect();
  });

  it("builds from the saved form for the owner, hides it from other teachers", async () => {
    as("teacherB");
    expect(await buildSessionNarrativeAction(ids.session)).toMatchObject({ ok: false });
    as("teacherA");
    const r = await buildSessionNarrativeAction(ids.session);
    expect(r).toMatchObject({ ok: true, thin: false });
    if (r.ok) expect(r.text).toMatch(/^Nia received a direct SEIT session on an individual basis lasting 45 minutes\./);
    expect(await db.sessionNarrative.count({ where: { sessionId: ids.session } })).toBe(0); // building saves nothing
  });

  it("saves, edits and deletes without changing the note's updatedAt", async () => {
    const before = (await db.session.findUniqueOrThrow({ where: { id: ids.session } })).updatedAt;
    as("teacherB");
    expect(await saveSessionNarrativeAction(ids.session, "nope")).toMatchObject({ ok: false });
    as("teacherA");
    expect(await saveSessionNarrativeAction(ids.session, "   ")).toMatchObject({ ok: false });
    expect(await saveSessionNarrativeAction(ids.session, "First version.")).toMatchObject({ ok: true });
    as("admin");
    expect(await saveSessionNarrativeAction(ids.session, "Edited by admin.")).toMatchObject({ ok: true });
    expect((await db.sessionNarrative.findUniqueOrThrow({ where: { sessionId: ids.session } })).text).toBe("Edited by admin.");
    expect((await db.session.findUniqueOrThrow({ where: { id: ids.session } })).updatedAt).toEqual(before);
    as("teacherA");
    expect(await deleteSessionNarrativeAction(ids.session)).toMatchObject({ ok: true });
    expect(await db.sessionNarrative.count({ where: { sessionId: ids.session } })).toBe(0);
  });

  it("is locked once the note is signed and carried into an amendment", async () => {
    as("teacherA");
    await saveSessionNarrativeAction(ids.session, "Signed narrative.");
    await db.session.update({ where: { id: ids.session }, data: { status: "SIGNED", signedAt: new Date() } });
    expect(await saveSessionNarrativeAction(ids.session, "Changed after signing.")).toMatchObject({ ok: false });
    expect(await deleteSessionNarrativeAction(ids.session)).toMatchObject({ ok: false });
    as("admin");
    expect(await saveSessionNarrativeAction(ids.session, "Admin change.")).toMatchObject({ ok: false });
    as("teacherA");
    const { createAmendmentAction } = await import("@/lib/actions/signing");
    await createAmendmentAction(ids.session).catch(() => {}); // redirect() throws
    const v2 = await db.session.findUniqueOrThrow({ where: { supersedesId: ids.session }, include: { narrative: true } });
    expect(v2.narrative?.text).toBe("Signed narrative.");
    expect(await saveSessionNarrativeAction(v2.id, "Amended narrative.")).toMatchObject({ ok: true });
    await db.session.delete({ where: { id: v2.id } });
    await db.session.update({ where: { id: ids.session }, data: { status: "DRAFT", signedAt: null } });
  });

  it("is removed with its session", async () => {
    as("teacherA");
    await saveSessionNarrativeAction(ids.session, "Will be deleted with the session.");
    expect(await deleteSessionAction(ids.session)).toMatchObject({ ok: true });
    expect(await db.sessionNarrative.count({ where: { sessionId: ids.session } })).toBe(0);
  });
});
