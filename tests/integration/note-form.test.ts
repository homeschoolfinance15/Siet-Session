/**
 * Session note settings: who may change them, and what they do to drafts, signing and signed notes.
 * Needs TEST_DATABASE_URL.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let currentToken: string | null = null;
vi.mock("@/lib/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/session")>()),
  readSessionCookie: async () => currentToken,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("session note settings (integration)", async () => {
  const { db } = await import("@/lib/db");
  const { randomToken, sha256Hex } = await import("@/lib/crypto");
  const { getOrg } = await import("@/lib/org");
  const { sampleNote } = await import("@/lib/pdf/sample");
  const { resolveNoteForm, standardNoteForm } = await import("@/lib/schema/note-form");
  const { saveNoteFormAction } = await import("@/lib/actions/note-form");
  const { signSessionAction } = await import("@/lib/actions/signing");
  const { addGoalAction } = await import("@/lib/actions/children");
  const previewRoute = await import("@/app/api/admin/note-preview/route");

  const tag = `n${Date.now()}`;
  type Key = "teacher" | "admin";
  const tokens = {} as Record<Key, string>;
  const ids = {} as Record<Key | "child", string>;
  const as = (key: Key) => {
    currentToken = tokens[key];
  };
  const sigPng = `data:image/png;base64,${readFileSync(path.join(__dirname, "../pdf/fixtures/signature.png")).toString("base64")}`;
  const sign = (id: string, certification: string) =>
    signSessionAction(id, {
      signature: { kind: "draw", dataUrl: sigPng },
      certificationNumber: null,
      title: null,
      saveAsDefault: false,
      confirmWarnings: true,
      certify: true,
      certification,
      expectedUpdatedAt: null,
    });
  const draft = async (startTime: string, note = sampleNote()) =>
    (await db.session.create({ data: { childId: ids.child, teacherId: ids.teacher, sessionDate: new Date("2026-11-02T00:00:00Z"), startTime, endTime: `${startTime.slice(0, 2)}:59`, formData: note } })).id;

  beforeAll(async () => {
    await db.appSettings.upsert({ where: { id: "singleton" }, create: { id: "singleton" }, update: { noteForm: {} } });
    for (const [key, role] of [["teacher", "TEACHER"], ["admin", "ADMIN"]] as const) {
      const u = await db.user.create({ data: { email: `${key}-${tag}@test.local`, passwordHash: "x", name: `${key} ${tag}`, role, status: "APPROVED" } });
      const token = randomToken(32);
      await db.authSession.create({ data: { id: sha256Hex(token), userId: u.id, expiresAt: new Date(Date.now() + 86400_000) } });
      ids[key] = u.id;
      tokens[key] = token;
    }
    const child = await db.child.create({ data: { teacherId: ids.teacher, firstName: "Note", lastName: tag, nycId: tag.slice(-9), dob: new Date("2021-03-14T00:00:00Z") } });
    ids.child = child.id;
  });
  afterAll(async () => {
    await db.appSettings.update({ where: { id: "singleton" }, data: { noteForm: {} } });
    await db.$disconnect();
  });

  it("can only be changed by an admin", async () => {
    as("teacher");
    await expect(saveNoteFormAction(standardNoteForm())).rejects.toThrow();
    expect((await previewRoute.GET()).status).toBe(403);
  });

  it("refuses an empty list, a name used twice and a blank certification", async () => {
    as("admin");
    const empty = standardNoteForm();
    empty.choices.intensities = empty.choices.intensities.map((c) => ({ ...c, hidden: true }));
    expect(await saveNoteFormAction(empty)).toMatchObject({ ok: false, error: expect.stringContaining("Intensity") });
    const twice = standardNoteForm();
    twice.choices.intensities[0]!.label = "High";
    expect(await saveNoteFormAction(twice)).toMatchObject({ ok: false, error: expect.stringContaining("twice") });
    expect(await saveNoteFormAction({ ...standardNoteForm(), certification: " " })).toMatchObject({ ok: false });
  });

  it("applies new rules and wording when signing, and keeps signed notes as they were", async () => {
    const before = standardNoteForm().certification;
    as("teacher");
    const first = await draft("08:00");
    expect(await sign(first, before)).toMatchObject({ ok: true });

    as("admin");
    const form = standardNoteForm();
    form.certification = `I confirm visit ${tag}.`;
    form.rules.plan = "REQUIRED";
    form.choices.goal_areas.unshift({ value: "custom_music_a1", label: "Music", hidden: false });
    expect(await saveNoteFormAction(form)).toMatchObject({ ok: true });
    expect((await previewRoute.GET()).headers.get("content-type")).toBe("application/pdf");

    as("teacher");
    const note = sampleNote();
    note.plan_for_next_session = null;
    const second = await draft("10:00", note);
    // The teacher's page still showed the old certification.
    expect(await sign(second, before)).toMatchObject({ ok: false, error: expect.stringContaining("Reload") });
    expect(await sign(second, form.certification)).toMatchObject({ ok: false, errors: { plan_for_next_session: expect.any(String) } });
    await db.session.update({ where: { id: second }, data: { formData: sampleNote() } });
    expect(await sign(second, form.certification)).toMatchObject({ ok: true });

    const [a, b] = await Promise.all([first, second].map((id) => db.session.findUniqueOrThrow({ where: { id } })));
    expect(resolveNoteForm(a!.noteForm).certification).toBe(before);
    expect(resolveNoteForm(b!.noteForm).certification).toBe(form.certification);
  });

  it("offers the organization's goal areas for a child's goals, and keeps the name of a removed one", async () => {
    as("teacher");
    const fd = (area: string) => {
      const f = new FormData();
      f.set("area", area);
      f.set("text", "Will clap along to a song.");
      return f;
    };
    expect(await addGoalAction(ids.child, {}, fd("custom_music_a1"))).toMatchObject({ ok: true });
    expect(await addGoalAction(ids.child, {}, fd("custom_unknown"))).toMatchObject({ fieldErrors: { area: expect.any(Array) } });

    as("admin");
    const { noteForm } = await getOrg();
    noteForm.choices.goal_areas = noteForm.choices.goal_areas.filter((c) => c.value !== "custom_music_a1");
    expect(await saveNoteFormAction(noteForm)).toMatchObject({ ok: true });
    expect((await getOrg()).noteForm.choices.goal_areas).toContainEqual({ value: "custom_music_a1", label: "Music", hidden: true });
    as("teacher");
    expect(await addGoalAction(ids.child, {}, fd("custom_music_a1"))).toHaveProperty("fieldErrors");
  });
});
