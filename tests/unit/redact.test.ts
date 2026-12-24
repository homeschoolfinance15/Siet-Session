import { describe, expect, it } from "vitest";
import { redactChildIdentifiers } from "@/lib/ai/redact";
import { buildParseContext, restoreGoalTexts } from "@/lib/ai/session-context";
import { emptySessionNote } from "@/lib/schema/sessionNote";

const child = { firstName: "Dina", lastName: "Rosen", nycId: "123456789", dobISO: "2021-05-06" };

describe("redactChildIdentifiers", () => {
  it("removes names, NYC ID and DOB in common formats", () => {
    const out = redactChildIdentifiers(
      "Dina Rosen (ID 123456789, born 05/06/2021 or 5/6/2021 or 2021-05-06) played. ROSEN laughed; dina's turn.",
      child,
    );
    expect(out).not.toMatch(/dina|rosen|123456789|2021/i);
    expect(out).toContain("[ID]");
    expect(out).toContain("[date]");
    expect(out.startsWith("The child")).toBe(true);
  });

  it("doesn't touch words that merely contain the name", () => {
    expect(redactChildIdentifiers("Dinah and Rosenberg", { ...child })).toBe("Dinah and Rosenberg");
  });
});

describe("AI parse context", () => {
  it("contains no child identifiers", async () => {
    const goals = [{ id: "g1", area: "communication_language" as const, text: "Dina will use 2-word phrases", active: true }];
    const ctx = buildParseContext(
      { startTime: "09:00", endTime: "09:30", sessionDate: new Date("2026-11-02T00:00:00Z") },
      { firstName: "Dina", lastName: "Rosen", nycId: "123456789", dob: new Date("2021-05-06T00:00:00Z"), mandateFrequency: 3, mandateMinutes: 30, indirectFrequency: null, indirectMinutes: null },
      goals,
    );
    const json = JSON.stringify(ctx);
    expect(json).not.toMatch(/Dina|Rosen|123456789|2021-05-06/);
    expect(ctx.goals[0]!.text).toBe("The child will use 2-word phrases");

    // ...and linked goals get their original wording back for the teacher.
    const n = emptySessionNote();
    n.goals_addressed = [{ child_goal_id: "g1", goal_text: "The child will use 2-word phrases", progress: null }];
    expect(restoreGoalTexts(n, goals).goals_addressed[0]!.goal_text).toBe("Dina will use 2-word phrases");
  });
});
