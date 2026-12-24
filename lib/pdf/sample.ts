import { emptySessionNote, type SessionNote } from "@/lib/schema/sessionNote";
import { standardNoteForm } from "@/lib/schema/note-form";
import type { NotePdfInput } from "./sessionNotePdf";

/** A fully filled, deterministic note used by the PDF snapshot test and the sample script. */
export function sampleNote(): SessionNote {
  const n = emptySessionNote();
  n.session_type = "direct";
  n.format = { type: "individual", group_size: null };
  n.goal_areas = { selected: ["communication_language", "social_emotional"], other_text: null };
  n.goals_addressed = [
    { child_goal_id: null, goal_text: "Will request preferred items using 2-3 word phrases in 4 of 5 opportunities.", progress: "emerging" },
  ];
  n.progress_after_break = "not_applicable";
  n.activity_setting = { selected: ["centers_free_play", "snack_meal"], description: "Play-doh at the sensory table, then snack with two peers." };
  n.strategies_used = { selected: ["modeling", "wait_time", "praise_reinforcement", "other"], other_text: "Sabotage (items out of reach)" };
  n.support_given = { types: ["verbal", "verbal_model"], degree: "moderate" };
  n.child_outcome = { accuracy_percent: null, successes: 6, opportunities: 10 };
  n.child_response_engagement = { selected: ["engaged_with_support"], other_text: null };
  n.behavior = { selected: ["redirected_easily"], other_text: null, trigger: "Peer took the rolling pin", what_helped: "First-then card", length: "under_1_min", intensity: "low" };
  n.collaboration_log = [
    {
      with: "teacher",
      provider_type: null,
      goals: [{ child_goal_id: null, goal_text: n.goals_addressed[0]!.goal_text }],
      description: "Ms. Cohen – shared the carrier phrase \"I want ___\" to use at snack.",
    },
  ];
  n.child_performance_narrative =
    "SEIT modeled \"I want ___\" during play-doh and snack. With a verbal model the child said \"want blue\" and \"more cracker\" (6 of 10 opportunities). Without a model the child pointed or reached. When a peer took the rolling pin the child cried briefly; a first-then card helped and the child returned to play in under a minute.";
  n.plan_for_next_session = "Continue carrier phrase with fading verbal model; bring choice board for snack.";
  return n;
}

export function samplePdfInput(note: SessionNote, overrides: Partial<NotePdfInput> = {}): NotePdfInput {
  return {
    org: { name: "Almond Tree NY Inc.", address: "263 Troy Ave, Brooklyn NY 11213" },
    child: { firstName: "Sample", lastName: "Child", nycId: "123456789", dob: "2021-03-14" },
    seitName: "Test Teacher",
    site: "Little Stars Preschool",
    sessionDate: "2026-11-02",
    startTime: "09:00",
    endTime: "10:00",
    mandate: { frequency: 3, minutes: 60 },
    note,
    form: {
      ...standardNoteForm(),
      footer:
        "Keep the original note in the child's file. Each note should name one IEP goal, the activity, the support you gave, and how the child did. The weekly DOE SEIT Service Form is separate and still needs its required signatures.",
    },
    signature: null,
    version: 1,
    ...overrides,
  };
}
