import { describe, expect, it } from "vitest";
import { coerceSessionNote, emptySessionNote, normalizeSessionNote, sessionNoteSchema } from "@/lib/schema/sessionNote";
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
