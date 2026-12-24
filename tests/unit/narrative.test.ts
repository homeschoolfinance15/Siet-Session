import { describe, expect, it } from "vitest";
import { generateNarrative, hasNarrativeContent, joinList, sentence } from "@/lib/narrative";
import { sampleNote } from "@/lib/pdf/sample";
import { emptySessionNote } from "@/lib/schema/sessionNote";

describe("narrative helpers", () => {
  it("joins lists and builds sentences", () => {
    expect(joinList(["a"])).toBe("a");
    expect(joinList(["a", "b"])).toBe("a and b");
    expect(joinList(["a", "b", "c"])).toBe("a, b and c");
    expect(sentence("  hello   world ")).toBe("Hello world.");
    expect(sentence("Done!")).toBe("Done!");
  });
});

describe("generateNarrative", () => {
  it("writes a deterministic narrative from the sample note", () => {
    const note = sampleNote();
    const a = generateNarrative(note, { childName: "Dina", minutes: 60 });
    expect(a).toBe(generateNarrative(note, { childName: "Dina", minutes: 60 }));
    expect(a).toMatch(/^Dina received a/);
    expect(a).toContain("SEIT session");
    expect(a.split("\n\n").length).toBeGreaterThan(1);
    expect(a).not.toMatch(/undefined|null|\.\./);
  });

  it("covers make-up, shortened, outcome, behavior and collaboration", () => {
    const note = emptySessionNote();
    note.session_type = "direct";
    note.format = { type: "group", group_size: 3 };
    note.make_up_session = { is_make_up: true, missed_session_date: "2026-11-02", reason: "student_absence" };
    note.session_shortened = { is_shortened: true, face_to_face_minutes: 25, reason: "early dismissal." };
    note.activity_setting.selected = ["circle_whole_group", "table_work"];
    note.goals_addressed = [{ child_goal_id: null, goal_text: "Will request items with 2-word phrases.", progress: "emerging" }];
    note.strategies_used = { selected: ["modeling", "other"], other_text: "song cues" };
    note.support_given = { types: ["verbal", "visual"], degree: "moderate" };
    note.child_outcome = { accuracy_percent: null, successes: 4, opportunities: 5 };
    note.child_response_engagement.selected = ["engaged_with_support"];
    note.behavior = { selected: ["refusal"], other_text: null, trigger: "a transition", what_helped: "a first-then board", length: "1_to_5_min", intensity: "low" };
    const goal = { child_goal_id: null, goal_text: "Will request items with 2-word phrases." };
    note.collaboration_log = [
      { with: "teacher", provider_type: null, goals: [goal], description: "Shared the visual schedule." },
      { with: "related_provider", provider_type: "speech_therapist", goals: [goal, { child_goal_id: null, goal_text: "Will take turns." }], description: "agreed on cues" },
    ];
    const t = generateNarrative(note, { childName: "Ari", minutes: 30 });
    expect(t).toContain("Ari received a direct SEIT session in a group of 3 children.");
    expect(t).toContain("This was a make-up session for the session missed on 11/02/2026 due to student absence.");
    expect(t).toContain("The session was shortened to 25 minutes of face-to-face time because early dismissal.");
    expect(t).toContain("The session took place during circle / whole group and table work.");
    expect(t).toContain('Toward the goal "Will request items with 2-word phrases", Ari\'s skills are emerging.');
    expect(t).toContain("The SEIT used modeling and song cues to support learning.");
    expect(t).toContain("Ari required moderate support, including verbal and visual prompts.");
    expect(t).toContain("Ari responded correctly in 4 of 5 opportunities (80% accuracy).");
    expect(t).toContain("During the session, Ari was engaged with support.");
    expect(t).toContain("Ari displayed refusal, triggered by a transition (lasting 1 to 5 min, low intensity).");
    expect(t).toContain("What helped: a first-then board.");
    expect(t).toContain('The SEIT collaborated with the classroom teacher regarding the goal "Will request items with 2-word phrases". Shared the visual schedule.');
    expect(t).toContain('The SEIT collaborated with the speech therapist regarding the goals "Will request items with 2-word phrases" and "Will take turns". Agreed on cues.');
  });

  it("falls back to 'the child' and reports when the form is empty", () => {
    const note = emptySessionNote();
    expect(hasNarrativeContent(note)).toBe(false);
    expect(generateNarrative(note)).toBe("The child received a SEIT session.");
  });
});
