import { describe, expect, it } from "vitest";
import { applyConflicts, mergeAiResult } from "@/lib/ai/merge";
import { emptySessionNote } from "@/lib/schema/sessionNote";

describe("mergeAiResult", () => {
  it("fills empty fields and marks them as AI-filled", () => {
    const incoming = emptySessionNote();
    incoming.session_type = "direct";
    incoming.child_performance_narrative = "Did well";
    const r = mergeAiResult(emptySessionNote(), [], incoming);
    expect(r.note.session_type).toBe("direct");
    expect(r.aiFilled).toEqual(expect.arrayContaining(["session_type", "child_performance_narrative"]));
    expect(r.conflicts).toEqual([]);
  });

  it("replaces values that are still AI-highlighted", () => {
    const cur = emptySessionNote();
    cur.support_given.degree = "minimal";
    const inc = emptySessionNote();
    inc.support_given.degree = "moderate";
    const r = mergeAiResult(cur, ["support_given.degree"], inc);
    expect(r.note.support_given.degree).toBe("moderate");
    expect(r.conflicts).toEqual([]);
  });

  it("never silently overwrites the teacher's own scalar edits", () => {
    const cur = emptySessionNote();
    cur.support_given.degree = "significant";
    const inc = emptySessionNote();
    inc.support_given.degree = "minimal";
    const r = mergeAiResult(cur, [], inc);
    expect(r.note.support_given.degree).toBe("significant");
    expect(r.conflicts).toEqual([{ path: "support_given.degree", current: "significant", incoming: "minimal" }]);
    const applied = applyConflicts(r.note, r.aiFilled, inc, r.conflicts);
    expect(applied.note.support_given.degree).toBe("minimal");
  });

  it("asks before replacing the teacher's collaboration log", () => {
    const entry = { with: "parent" as const, provider_type: null, goals: [], description: "Mine" };
    const cur = { ...emptySessionNote(), collaboration_log: [entry] };
    const inc = { ...emptySessionNote(), collaboration_log: [{ ...entry, description: "AI" }] };
    const r = mergeAiResult(cur, [], inc);
    expect(r.note.collaboration_log).toEqual([entry]);
    expect(r.conflicts.map((c) => c.path)).toEqual(["collaboration_log"]);
    expect(mergeAiResult(emptySessionNote(), [], inc).aiFilled).toContain("collaboration_log");
  });

  it("adds new multi-select options to the teacher's choices", () => {
    const cur = emptySessionNote();
    cur.strategies_used.selected = ["modeling"];
    const inc = emptySessionNote();
    inc.strategies_used.selected = ["wait_time", "modeling"];
    const r = mergeAiResult(cur, [], inc);
    expect(r.note.strategies_used.selected).toEqual(["modeling", "wait_time"]);
    expect(r.conflicts).toEqual([]);
  });
});
