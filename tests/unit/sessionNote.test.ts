import { describe, expect, it } from "vitest";
import { coerceSessionNote, emptySessionNote, normalizeSessionNote, sessionNoteSchema, upgradeDraftNote } from "@/lib/schema/sessionNote";
import { sampleNote } from "@/lib/pdf/sample";

describe("session note schema", () => {
  it("accepts the empty note and a fully filled note", () => {
    expect(sessionNoteSchema.safeParse(emptySessionNote()).success).toBe(true);
    expect(sessionNoteSchema.safeParse(sampleNote()).success).toBe(true);
  });

  it("rejects values that aren't on the paper form", () => {
    const n = sampleNote() as unknown as Record<string, unknown>;
    (n.strategies_used as { selected: string[] }).selected.push("hypnosis");
    expect(sessionNoteSchema.safeParse(n).success).toBe(false);
  });

  it("coerces garbage into a valid empty note instead of throwing", () => {
    for (const junk of [null, 42, "x", { session_type: "weird" }, []]) {
      const n = coerceSessionNote(junk);
      expect(sessionNoteSchema.safeParse(n).success).toBe(true);
    }
  });

  it("keeps valid parts when coercing partially valid data", () => {
    const n = coerceSessionNote({ ...emptySessionNote(), session_type: "direct", format: { type: "bogus", group_size: null } });
    expect(n.session_type).toBe("direct");
    expect(sessionNoteSchema.safeParse(n).success).toBe(true);
  });

  it("normalises conditional fields", () => {
    const n = sampleNote();
    n.format = { type: "individual", group_size: 4 };
    n.make_up_session = { is_make_up: false, missed_session_date: "2026-01-01", reason: "provider_absence" };
    n.strategies_used.selected = ["modeling"];
    n.strategies_used.other_text = "left over";
    const out = normalizeSessionNote(n);
    expect(out.format.group_size).toBeNull();
    expect(out.make_up_session.missed_session_date).toBeNull();
    expect(out.make_up_session.reason).toBeNull();
    expect(out.strategies_used.other_text).toBeNull();
  });
});

describe("notes written before the collaboration log", () => {
  const old = (collaboration: object) => {
    const note: Record<string, unknown> = { ...sampleNote(), collaboration };
    delete note.collaboration_log;
    return note;
  };
  const answered = { occurred: true, with: ["teacher", "parent"], topics: ["strategy"], details: "Shared the schedule." };

  it("keeps a signed note's answers as they were", () => {
    const stored = old(answered);
    expect(coerceSessionNote(stored)).toEqual({ ...stored, collaboration_log: [] });
  });

  it("turns a draft's answers into log entries to complete", () => {
    const n = upgradeDraftNote(coerceSessionNote(old(answered)));
    expect(n.collaboration).toBeUndefined();
    expect(n.collaboration_log.map((e) => e.with)).toEqual(["teacher", "parent"]);
    expect(n.collaboration_log[0]!.description).toBe("Topic: strategy. Shared the schedule.");
  });

  it("starts an empty log when a draft had no collaboration", () => {
    for (const occurred of [null, false]) {
      const n = upgradeDraftNote(coerceSessionNote(old({ occurred, with: [], topics: [], details: null })));
      expect(n.collaboration).toBeUndefined();
      expect(n.collaboration_log).toEqual([]);
    }
  });
});
