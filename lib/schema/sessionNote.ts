import { z } from "zod";

/**
 * SEIT Session Note — the AI output schema AND the stored form data (Session.formData).
 * Header fields (child name, NYC ID, DOB, SEIT name, mandate, signature) come from
 * the database and are intentionally NOT part of this schema.
 *
 * Option values mirror the Almond Tree paper form. Human-readable labels live in ./labels.ts.
 */

export const SESSION_TYPES = ["direct", "indirect"] as const;
export const FORMAT_TYPES = ["individual", "group"] as const;
export const MAKE_UP_REASONS = ["provider_absence", "student_absence"] as const;

export const GOAL_AREAS = [
  "cognitive",
  "communication_language",
  "social_emotional",
  "adaptive_self_help",
  "fine_motor",
  "gross_motor",
  "pre_academic",
  "play_skills",
  "behavior_self_regulation",
  "other",
] as const;

export const PROGRESS = ["mastered", "evident", "emerging", "not_yet_observed", "regression_noted"] as const;

export const PROGRESS_AFTER_BREAK = [
  "holiday_school_closure",
  "child_absence",
  "seit_absence",
  "not_applicable",
] as const;

export const ACTIVITY_SETTINGS = [
  "circle_whole_group",
  "small_group",
  "centers_free_play",
  "table_work",
  "read_aloud_book",
  "snack_meal",
  "outdoor_gym",
  "transition_clean_up",
  "art",
  "sensory",
  "dramatic_play",
  "blocks_puzzles",
  "music_movement",
] as const;

export const STRATEGIES = [
  "modeling",
  "visual_supports",
  "first_then",
  "wait_time",
  "praise_reinforcement",
  "choice_making",
  "social_story_script",
  "task_analysis",
  "narration",
  "redirection",
  "repetition_routine",
  "peer_modeling",
  "sensory_break",
  "prompt_fading",
  "other",
] as const;

export const SUPPORT_TYPES = [
  "verbal",
  "visual",
  "gestural",
  "verbal_model",
  "carrier_phrase",
  "tactile_hand_over_hand",
  "physical",
] as const;

export const SUPPORT_DEGREES = ["independent", "minimal", "moderate", "significant"] as const;

export const ENGAGEMENT = [
  "fully_engaged",
  "engaged_with_support",
  "brief_attention",
  "needed_frequent_redirection",
  "resistant_refused",
  "tired_unwell",
  "other",
] as const;

export const BEHAVIORS = [
  "no_concerns",
  "redirected_easily",
  "crying_tantrum",
  "refusal",
  "bolting_elopement",
  "hitting_kicking",
  "biting",
  "throwing_property",
  "self_injury",
  "self_stimulatory",
  "other",
] as const;

export const BEHAVIOR_LENGTHS = ["under_1_min", "1_to_5_min", "5_to_10_min", "10_plus_min"] as const;
export const INTENSITIES = ["low", "medium", "high"] as const;
export const COLLAB_WITH = ["teacher", "related_provider", "parent"] as const;
export const COLLAB_TOPICS = ["strategy", "progress", "schedule", "concern"] as const;

const text = (max = 4000) => z.string().max(max);
const nullableText = (max = 4000) => text(max).nullable();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const goalAddressedSchema = z.object({
  child_goal_id: z.string().nullable(),
  goal_text: text(2000),
  progress: z.enum(PROGRESS).nullable(),
});

export const sessionNoteSchema = z.object({
  session_type: z.enum(SESSION_TYPES).nullable(),

  format: z.object({
    type: z.enum(FORMAT_TYPES).nullable(),
    group_size: z.number().int().min(2).max(30).nullable(),
  }),

  make_up_session: z.object({
    is_make_up: z.boolean(),
    missed_session_date: isoDate.nullable(),
    reason: z.enum(MAKE_UP_REASONS).nullable(),
  }),

  session_shortened: z.object({
    is_shortened: z.boolean(),
    face_to_face_minutes: z.number().int().min(0).max(600).nullable(),
    reason: nullableText(1000),
  }),

  goal_areas: z.object({
    selected: z.array(z.enum(GOAL_AREAS)),
    other_text: nullableText(300),
  }),

  goals_addressed: z.array(goalAddressedSchema).max(10),

  progress_after_break: z.enum(PROGRESS_AFTER_BREAK).nullable(),

  activity_setting: z.object({
    selected: z.array(z.enum(ACTIVITY_SETTINGS)),
    description: nullableText(2000),
  }),

  strategies_used: z.object({
    selected: z.array(z.enum(STRATEGIES)),
    other_text: nullableText(300),
  }),

  support_given: z.object({
    types: z.array(z.enum(SUPPORT_TYPES)),
    degree: z.enum(SUPPORT_DEGREES).nullable(),
  }),

  child_outcome: z.object({
    accuracy_percent: z.number().min(0).max(100).nullable(),
    successes: z.number().int().min(0).max(1000).nullable(),
    opportunities: z.number().int().min(0).max(1000).nullable(),
  }),

  child_response_engagement: z.object({
    selected: z.array(z.enum(ENGAGEMENT)),
    other_text: nullableText(300),
  }),

  behavior: z.object({
    selected: z.array(z.enum(BEHAVIORS)),
    other_text: nullableText(300),
    trigger: nullableText(1000),
    what_helped: nullableText(1000),
    length: z.enum(BEHAVIOR_LENGTHS).nullable(),
    intensity: z.enum(INTENSITIES).nullable(),
  }),

  collaboration: z.object({
    occurred: z.boolean().nullable(),
    with: z.array(z.enum(COLLAB_WITH)),
    topics: z.array(z.enum(COLLAB_TOPICS)),
    details: nullableText(2000),
  }),

  child_performance_narrative: nullableText(8000),
  plan_for_next_session: nullableText(4000),

  ai_meta: z.object({
    missing_fields: z.array(z.string().max(200)).max(100),
    notes_for_reviewer: z.array(z.string().max(1000)).max(50),
  }),
});

export type SessionNote = z.infer<typeof sessionNoteSchema>;
export type GoalAddressed = z.infer<typeof goalAddressedSchema>;

export function emptySessionNote(): SessionNote {
  return {
    session_type: null,
    format: { type: null, group_size: null },
    make_up_session: { is_make_up: false, missed_session_date: null, reason: null },
    session_shortened: { is_shortened: false, face_to_face_minutes: null, reason: null },
    goal_areas: { selected: [], other_text: null },
    goals_addressed: [{ child_goal_id: null, goal_text: "", progress: null }],
    progress_after_break: null,
    activity_setting: { selected: [], description: null },
    strategies_used: { selected: [], other_text: null },
    support_given: { types: [], degree: null },
    child_outcome: { accuracy_percent: null, successes: null, opportunities: null },
    child_response_engagement: { selected: [], other_text: null },
    behavior: {
      selected: [],
      other_text: null,
      trigger: null,
      what_helped: null,
      length: null,
      intensity: null,
    },
    collaboration: { occurred: null, with: [], topics: [], details: null },
    child_performance_narrative: null,
    plan_for_next_session: null,
    ai_meta: { missing_fields: [], notes_for_reviewer: [] },
  };
}

/**
 * Loads stored JSON defensively: anything that doesn't parse falls back to defaults
 * field-by-field so a single bad value never makes a draft unopenable.
 */
export function coerceSessionNote(input: unknown): SessionNote {
  const parsed = sessionNoteSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const base = emptySessionNote();
  if (!input || typeof input !== "object") return base;
  const out: Record<string, unknown> = { ...base };
  for (const key of Object.keys(sessionNoteSchema.shape) as (keyof SessionNote)[]) {
    const fieldSchema = sessionNoteSchema.shape[key];
    const r = fieldSchema.safeParse((input as Record<string, unknown>)[key]);
    if (r.success) out[key] = r.data;
  }
  return out as SessionNote;
}

/** Drops values that conditional UI would hide (e.g. group size when Individual). */
export function normalizeSessionNote(n: SessionNote): SessionNote {
  const note: SessionNote = structuredClone(n);
  if (note.format.type !== "group") note.format.group_size = null;
  if (!note.make_up_session.is_make_up) {
    note.make_up_session.missed_session_date = null;
    note.make_up_session.reason = null;
  }
  if (!note.session_shortened.is_shortened) {
    note.session_shortened.face_to_face_minutes = null;
    note.session_shortened.reason = null;
  }
  if (!note.goal_areas.selected.includes("other")) note.goal_areas.other_text = null;
  if (!note.strategies_used.selected.includes("other")) note.strategies_used.other_text = null;
  if (!note.child_response_engagement.selected.includes("other")) note.child_response_engagement.other_text = null;
  if (!note.behavior.selected.includes("other")) note.behavior.other_text = null;
  if (note.collaboration.occurred !== true) {
    note.collaboration.with = [];
    note.collaboration.topics = [];
    if (note.collaboration.occurred === false) note.collaboration.details = null;
  }
  return note;
}
