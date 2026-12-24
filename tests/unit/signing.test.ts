import { describe, expect, it } from "vitest";
import { validateForSigning } from "@/lib/validation/signing";
import { emptyCollabEntry, emptySessionNote } from "@/lib/schema/sessionNote";
import { sampleNote } from "@/lib/pdf/sample";

const header = { startTime: "09:00", endTime: "10:00", mandateMinutes: 60 };

describe("validateForSigning", () => {
  it("passes a complete note", () => {
    const r = validateForSigning(sampleNote(), header);
    expect(r.errors).toEqual({});
    expect(r.warnings).toEqual([]);
  });

  it("blocks an empty note with the required items", () => {
    const r = validateForSigning(emptySessionNote(), header);
    expect(Object.keys(r.errors).sort()).toEqual(
      ["child_performance_narrative", "format.type", "goals_addressed.0.goal_text", "session_type"].sort(),
    );
  });

  it("requires end time after start time", () => {
    expect(validateForSigning(sampleNote(), { ...header, endTime: "08:59" }).errors.endTime).toBeTruthy();
    expect(validateForSigning(sampleNote(), { ...header, endTime: "09:00" }).errors.endTime).toBeTruthy();
  });

  it("requires conditional details", () => {
    const n = sampleNote();
    n.format = { type: "group", group_size: null };
    n.make_up_session = { is_make_up: true, missed_session_date: null, reason: null };
    n.session_shortened = { is_shortened: true, face_to_face_minutes: null, reason: "  " };
    n.behavior.selected = ["other"];
    n.behavior.other_text = null;
    const r = validateForSigning(n, header);
    expect(Object.keys(r.errors)).toEqual(
      expect.arrayContaining([
        "format.group_size",
        "make_up_session.missed_session_date",
        "make_up_session.reason",
        "session_shortened.face_to_face_minutes",
        "session_shortened.reason",
        "behavior.other_text",
      ]),
    );
  });

  it("requires who, which provider, a goal and a description for each collaboration, but not a collaboration", () => {
    const n = sampleNote();
    n.collaboration_log = [];
    expect(validateForSigning(n, header).errors).toEqual({});
    n.collaboration_log = [emptyCollabEntry(), { ...emptyCollabEntry(), with: "related_provider", description: " " }];
    expect(Object.keys(validateForSigning(n, header).errors).sort()).toEqual(
      [
        "collaboration_log.0.description",
        "collaboration_log.0.goals",
        "collaboration_log.0.with",
        "collaboration_log.1.description",
        "collaboration_log.1.goals",
        "collaboration_log.1.provider_type",
      ].sort(),
    );
  });

  it("rejects successes greater than opportunities", () => {
    const n = sampleNote();
    n.child_outcome = { accuracy_percent: null, successes: 6, opportunities: 5 };
    expect(validateForSigning(n, header).errors["child_outcome.successes"]).toBeTruthy();
  });

  it("warns (without blocking) about missing progress, degree, and mandate mismatch", () => {
    const n = sampleNote();
    n.goals_addressed[0]!.progress = null;
    n.support_given.degree = null;
    const r = validateForSigning(n, { ...header, endTime: "09:30" });
    expect(r.errors).toEqual({});
    expect(r.warnings.map((w) => w.path).sort()).toEqual(["goals_addressed.0.progress", "session_shortened.is_shortened", "support_given.degree"]);
  });

  it("does not warn about the mandate when the session is marked shortened", () => {
    const n = sampleNote();
    n.session_shortened = { is_shortened: true, face_to_face_minutes: 30, reason: "Child went home sick" };
    expect(validateForSigning(n, { ...header, endTime: "09:30" }).warnings).toEqual([]);
  });
});
