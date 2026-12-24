/**
 * First attend form: blocks new session notes until submitted. Needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let currentToken: string | null = null;
vi.mock("@/lib/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/session")>()),
  readSessionCookie: async () => currentToken,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("first attend form (integration)", async () => {
  const { db } = await import("@/lib/db");
  const { randomToken, sha256Hex } = await import("@/lib/crypto");
  const { emptySessionNote } = await import("@/lib/schema/sessionNote");
  const { createSessionAction } = await import("@/lib/actions/sessions");
  const { saveFirstAttendAction } = await import("@/lib/actions/children");
  const { deleteChildAction } = await import("@/lib/actions/delete");

  const tag = `f${Date.now()}`;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};

  async function makeUser(key: string) {
    const u = await db.user.create({ data: { email: `${key}-${tag}@test.local`, passwordHash: "x", name: key, role: "TEACHER", status: "APPROVED" } });
    tokens[key] = randomToken(32);
    ids[key] = u.id;
    await db.authSession.create({ data: { id: sha256Hex(tokens[key]!), userId: u.id, expiresAt: new Date(Date.now() + 86400_000) } });
  }
  const as = (key: string) => {
    currentToken = tokens[key]!;
  };
  const makeChild = (firstName: string) =>
    db.child.create({ data: { teacherId: ids.teacherA!, firstName, lastName: tag, nycId: `${firstName}${tag}`.slice(0, 20), dob: new Date("2021-01-01T00:00:00Z") } });
  const form = (values: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(values)) fd.set(k, v);
    return fd;
  };
  const submit = (childId: string, firstSessionDate: string) => saveFirstAttendAction(childId, {}, form({ firstSessionDate }));
  const start = (childId: string) => createSessionAction(childId, {}, form({ sessionDate: "2026-11-03", startTime: "09:00", endTime: "10:00", site: "" }));
  const sessions = (childId: string) => db.session.count({ where: { childId } });

  beforeAll(async () => {
    await makeUser("teacherA");
    await makeUser("teacherB");
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("blocks new sessions until the form is submitted", async () => {
    const child = await makeChild("New");
    as("teacherA");
    expect((await start(child.id)).error).toMatch(/First attend form/);
    expect(await sessions(child.id)).toBe(0);

    expect((await submit(child.id, "")).fieldErrors?.firstSessionDate).toBeTruthy();
    expect((await submit(child.id, "2999-01-01")).fieldErrors?.firstSessionDate).toBeTruthy();
    expect((await start(child.id)).error).toMatch(/First attend form/);

    expect(await submit(child.id, "2026-11-02")).toMatchObject({ ok: true });
    await expect(start(child.id)).rejects.toThrow("NEXT_REDIRECT");
    expect(await sessions(child.id)).toBe(1);
  });

  it("doesn't block children who already have sessions", async () => {
    const child = await makeChild("Existing");
    await db.session.create({
      data: { childId: child.id, teacherId: ids.teacherA!, sessionDate: new Date("2026-10-01T00:00:00Z"), startTime: "09:00", endTime: "10:00", formData: emptySessionNote() },
    });
    as("teacherA");
    await expect(start(child.id)).rejects.toThrow("NEXT_REDIRECT");
    expect(await sessions(child.id)).toBe(2);
  });

  it("keeps other teachers out, audits corrections, and goes away with the child", async () => {
    const child = await makeChild("Scoped");
    as("teacherB");
    expect(await submit(child.id, "2026-11-02")).toMatchObject({ error: "Child not found" });
    as("teacherA");
    await submit(child.id, "2026-11-02");
    await submit(child.id, "2026-11-01");
    const saved = await db.firstAttendForm.findUniqueOrThrow({ where: { childId: child.id } });
    expect(saved).toMatchObject({ firstSessionDate: new Date("2026-11-01T00:00:00Z"), submittedById: ids.teacherA });
    expect(await db.auditLog.count({ where: { targetId: child.id, action: "child.first_attend_update" } })).toBe(1);
    expect(await deleteChildAction(child.id, `Scoped ${tag}`)).toMatchObject({ ok: true });
    expect(await db.firstAttendForm.count({ where: { childId: child.id } })).toBe(0);
  });
});
