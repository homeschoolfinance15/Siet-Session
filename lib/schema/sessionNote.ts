import { z } from "zod";

/**
 * SEIT Session Note — the AI output schema AND the stored form data (Session.formData).
 * Header fields (child name, NYC ID, DOB, SEIT name, mandate, signature) come from
 * the database and are intentionally NOT part of this schema.
 *
 * The option values below are the standard form's, and their labels are in ./labels.ts. An organization can
 * rename, hide and add options (see ./note-form.ts), so a stored note may hold others.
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

export const COLLAB_LOG_WITH = ["parent", "teacher", "school_personnel", "related_provider"] as const;
export const RELATED_PROVIDERS = ["occupational_therapist", "speech_therapist", "social_worker", "physical_therapist"] as const;
export const COLLAB_LOG_MAX = 10;

// Options of the collaboration section that the log replaced. Only notes signed before the log use them.
export const COLLAB_WITH = ["teacher", "related_provider", "parent"] as const;
export const COLLAB_TOPICS = ["strategy", "progress", "schedule", "concern"] as const;

const text = (max = 4000) => z.string().max(max);
const nullableText = (max = 4000) => text(max).nullable();
/** A choice is stored by its key. Which keys an organization uses is in ./note-form. */
export const CHOICE_PATTERN = /^[a-z0-9_]{1,60}$/;
const choice = z.string().regex(CHOICE_PATTERN);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const goalAddressedSchema = z.object({
  child_goal_id: z.string().nullable(),
  goal_text: text(2000),
  progress: choice.nullable(),
});

export const collabGoalSchema = z.object({
  child_goal_id: z.string().nullable(),
  /** Copied when the goal is chosen, so later changes to the child's goals don't alter the note. */
  goal_text: text(2000),
});

export const collabEntrySchema = z.object({
  with: choice.nullable(),
  /** Only when `with` is "related_provider". */
  provider_type: choice.nullable(),
  goals: z.array(collabGoalSchema).max(20),
  description: nullableText(2000),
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
    selected: z.array(choice),
    other_text: nullableText(300),
  }),

  goals_addressed: z.array(goalAddressedSchema).max(10),

  progress_after_break: choice.nullable(),

  activity_setting: z.object({
    selected: z.array(choice),
    description: nullableText(2000),
  }),

  strategies_used: z.object({
    selected: z.array(choice),
    other_text: nullableText(300),
  }),

  support_given: z.object({
    types: z.array(choice),
    degree: choice.nullable(),
  }),

  child_outcome: z.object({
    accuracy_percent: z.number().min(0).max(100).nullable(),
    successes: z.number().int().min(0).max(1000).nullable(),
    opportunities: z.number().int().min(0).max(1000).nullable(),
  }),

  child_response_engagement: z.object({
    selected: z.array(choice),
    other_text: nullableText(300),
  }),

  behavior: z.object({
    selected: z.array(choice),
    other_text: nullableText(300),
    trigger: nullableText(1000),
    what_helped: nullableText(1000),
    length: choice.nullable(),
    intensity: choice.nullable(),
  }),

  /** One entry per conversation; empty when there was none. Defaulted because older notes don't have it. */
  collaboration_log: z.array(collabEntrySchema).max(COLLAB_LOG_MAX).default([]),

  /** Superseded by `collaboration_log`. Kept so notes signed before the log still show what was signed. */
  collaboration: z
    .object({
      occurred: z.boolean().nullable(),
      with: z.array(z.enum(COLLAB_WITH)),
      topics: z.array(z.enum(COLLAB_TOPICS)),
      details: nullableText(2000),
    })
    .optional(),

  child_performance_narrative: nullableText(8000),
  plan_for_next_session: nullableText(4000),

  ai_meta: z.object({
    missing_fields: z.array(z.string().max(200)).max(100),
    notes_for_reviewer: z.array(z.string().max(1000)).max(50),
  }),
});

export type SessionNote = z.infer<typeof sessionNoteSchema>;
export type GoalAddressed = z.infer<typeof goalAddressedSchema>;
export type CollabGoal = z.infer<typeof collabGoalSchema>;
export type CollabEntry = z.infer<typeof collabEntrySchema>;

export function emptyCollabEntry(): CollabEntry {
  return { with: null, provider_type: null, goals: [], description: null };
}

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
    collaboration_log: [],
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
  for (const e of note.collaboration_log) if (e.with !== "related_provider") e.provider_type = null;
  return note;
}

/**
 * Moves a draft written before the collaboration log onto the log: what the teacher had entered in
 * the old collaboration section becomes log entries for her to complete. Never use it on a signed note.
 */
export function upgradeDraftNote(n: SessionNote): SessionNote {
  const { collaboration: old, ...note } = structuredClone(n);
  if (!old) return n;
  const isOldPath = (p: string) => p === "collaboration" || p.startsWith("collaboration.");
  note.ai_meta.missing_fields = note.ai_meta.missing_fields.filter((p) => !isOldPath(p));
  const details = old.details?.trim() ?? "";
  const answered = old.with.length > 0 || old.topics.length > 0 || details !== "" || old.occurred === true;
  if (old.occurred === false || !answered || note.collaboration_log.length) return note;
  const topics = old.topics.length ? `Topic: ${old.topics.join(", ")}.` : "";
  const description = [topics, details].filter(Boolean).join(" ").slice(0, 2000) || null;
  const people = old.with.length ? old.with : [null];
  note.collaboration_log = people.map((w) => ({ ...emptyCollabEntry(), with: w, description }));
  return note;
}
