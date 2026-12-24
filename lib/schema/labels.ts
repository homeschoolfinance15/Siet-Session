/**
 * Human-readable labels — text matches the Almond Tree paper form exactly.
 * Used by the review UI and the PDF generator.
 */
import type {
  ACTIVITY_SETTINGS,
  BEHAVIORS,
  BEHAVIOR_LENGTHS,
  COLLAB_LOG_WITH,
  COLLAB_TOPICS,
  COLLAB_WITH,
  ENGAGEMENT,
  FORMAT_TYPES,
  GOAL_AREAS,
  INTENSITIES,
  MAKE_UP_REASONS,
  PROGRESS,
  PROGRESS_AFTER_BREAK,
  RELATED_PROVIDERS,
  SESSION_TYPES,
  STRATEGIES,
  SUPPORT_DEGREES,
  SUPPORT_TYPES,
} from "./sessionNote";

type LabelMap<T extends readonly string[]> = { [K in T[number]]: string };

export const SESSION_TYPE_LABELS: LabelMap<typeof SESSION_TYPES> = { direct: "Direct", indirect: "Indirect" };

export const FORMAT_LABELS: LabelMap<typeof FORMAT_TYPES> = { individual: "Individual", group: "Group" };

export const MAKE_UP_REASON_LABELS: LabelMap<typeof MAKE_UP_REASONS> = {
  provider_absence: "Provider absence",
  student_absence: "Student absence",
};

export const GOAL_AREA_LABELS: LabelMap<typeof GOAL_AREAS> = {
  cognitive: "Cognitive",
  communication_language: "Communication / language",
  social_emotional: "Social-emotional",
  adaptive_self_help: "Adaptive / self-help",
  fine_motor: "Fine motor",
  gross_motor: "Gross motor",
  pre_academic: "Pre-academic",
  play_skills: "Play skills",
  behavior_self_regulation: "Behavior / self-regulation",
  other: "Other",
};

export const PROGRESS_LABELS: LabelMap<typeof PROGRESS> = {
  mastered: "Mastered",
  evident: "Evident",
  emerging: "Emerging",
  not_yet_observed: "Not yet observed",
  regression_noted: "Regression noted",
};

export const PROGRESS_AFTER_BREAK_LABELS: LabelMap<typeof PROGRESS_AFTER_BREAK> = {
  holiday_school_closure: "Holiday / school closure",
  child_absence: "Child absence",
  seit_absence: "SEIT absence",
  not_applicable: "Not applicable",
};

export const ACTIVITY_LABELS: LabelMap<typeof ACTIVITY_SETTINGS> = {
  circle_whole_group: "Circle / whole group",
  small_group: "Small group",
  centers_free_play: "Centers / free play",
  table_work: "Table work",
  read_aloud_book: "Read-aloud / book",
  snack_meal: "Snack / meal",
  outdoor_gym: "Outdoor / gym",
  transition_clean_up: "Transition / clean-up",
  art: "Art",
  sensory: "Sensory",
  dramatic_play: "Dramatic play",
  blocks_puzzles: "Blocks / puzzles",
  music_movement: "Music / movement",
};

export const STRATEGY_LABELS: LabelMap<typeof STRATEGIES> = {
  modeling: "Modeling",
  visual_supports: "Visual supports",
  first_then: "First-then",
  wait_time: "Wait time",
  praise_reinforcement: "Praise / reinforcement",
  choice_making: "Choice making",
  social_story_script: "Social story / script",
  task_analysis: "Task analysis",
  narration: "Narration",
  redirection: "Redirection",
  repetition_routine: "Repetition / routine",
  peer_modeling: "Peer modeling",
  sensory_break: "Sensory break",
  prompt_fading: "Prompt fading",
  other: "Other",
};

export const SUPPORT_TYPE_LABELS: LabelMap<typeof SUPPORT_TYPES> = {
  verbal: "Verbal",
  visual: "Visual",
  gestural: "Gestural",
  verbal_model: "Verbal model",
  carrier_phrase: "Carrier phrase",
  tactile_hand_over_hand: "Tactile / hand-over-hand",
  physical: "Physical",
};

export const SUPPORT_DEGREE_LABELS: LabelMap<typeof SUPPORT_DEGREES> = {
  independent: "Independent",
  minimal: "Minimal",
  moderate: "Moderate",
  significant: "Significant",
};

export const ENGAGEMENT_LABELS: LabelMap<typeof ENGAGEMENT> = {
  fully_engaged: "Fully engaged",
  engaged_with_support: "Engaged with support",
  brief_attention: "Brief attention",
  needed_frequent_redirection: "Needed frequent redirection",
  resistant_refused: "Resistant / refused",
  tired_unwell: "Tired / unwell",
  other: "Other",
};

export const BEHAVIOR_LABELS: LabelMap<typeof BEHAVIORS> = {
  no_concerns: "No concerns",
  redirected_easily: "Redirected easily",
  crying_tantrum: "Crying / tantrum",
  refusal: "Refusal",
  bolting_elopement: "Bolting / elopement",
  hitting_kicking: "Hitting / kicking",
  biting: "Biting",
  throwing_property: "Throwing / property",
  self_injury: "Self-injury",
  self_stimulatory: "Self-stimulatory",
  other: "Other",
};

export const BEHAVIOR_LENGTH_LABELS: LabelMap<typeof BEHAVIOR_LENGTHS> = {
  under_1_min: "Under 1 min",
  "1_to_5_min": "1 to 5 min",
  "5_to_10_min": "5 to 10 min",
  "10_plus_min": "10+ min",
};

export const INTENSITY_LABELS: LabelMap<typeof INTENSITIES> = { low: "Low", medium: "Medium", high: "High" };

export const COLLAB_LOG_WITH_LABELS: LabelMap<typeof COLLAB_LOG_WITH> = {
  parent: "Parent",
  teacher: "Teacher",
  school_personnel: "Other school personnel",
  related_provider: "Related services provider",
};

export const RELATED_PROVIDER_LABELS: LabelMap<typeof RELATED_PROVIDERS> = {
  occupational_therapist: "Occupational therapist",
  speech_therapist: "Speech therapist",
  social_worker: "Social worker",
  physical_therapist: "Physical therapist",
};

// Labels of the earlier collaboration section (see COLLAB_WITH in ./sessionNote).
export const COLLAB_WITH_LABELS: LabelMap<typeof COLLAB_WITH> = {
  teacher: "Teacher",
  related_provider: "Related provider",
  parent: "Parent",
};

export const COLLAB_TOPIC_LABELS: LabelMap<typeof COLLAB_TOPICS> = {
  strategy: "Strategy",
  progress: "Progress",
  schedule: "Schedule",
  concern: "Concern",
};

/** Section titles + sub-captions, in paper-form order. */
export const SECTION_LABELS = {
  header: { title: "Session", caption: "" },
  goal_areas: { title: "IEP GOAL AREA(S)", caption: "check all that apply" },
  activity_setting: { title: "ACTIVITY / SETTING", caption: "check all that apply" },
  strategies_used: { title: "STRATEGIES USED", caption: "check all that apply" },
  support_given: { title: "SUPPORT GIVEN", caption: "type and degree" },
  child_outcome: { title: "CHILD'S OUTCOME", caption: "" },
  child_response_engagement: { title: "CHILD RESPONSE / ENGAGEMENT", caption: "" },
  progress: { title: "PROGRESS TOWARD GOAL", caption: "check one per goal" },
  behavior: { title: "BEHAVIOR", caption: "check all that apply" },
  collaboration_log: { title: "COLLABORATION LOG", caption: "one entry per conversation" },
  collaboration: { title: "COLLABORATION", caption: "classroom or program" },
  child_performance_narrative: {
    title: "CHILD'S PERFORMANCE / DATA",
    caption: "Say what you did, how much help the child needed, and what the child did. Add numbers when you can.",
  },
  plan_for_next_session: { title: "PLAN FOR NEXT SESSION", caption: "Next step for the goal, materials, or follow-up needed." },
} as const;

/**
 * Field path -> friendly label. Paths are what the AI reports in `ai_meta.missing_fields`
 * and what validation errors are keyed by. The review UI renders each field with
 * id `field-<path with dots>` so checklist items can scroll to it.
 */
export const FIELD_LABELS: Record<string, string> = {
  session_type: "Type (Direct / Indirect)",
  "format.type": "Format (Individual / Group)",
  "format.group_size": "Group size",
  "make_up_session.is_make_up": "Make-up session",
  "make_up_session.missed_session_date": "Date of missed session",
  "make_up_session.reason": "Make-up reason",
  "session_shortened.is_shortened": "Session shortened",
  "session_shortened.face_to_face_minutes": "Face-to-face minutes",
  "session_shortened.reason": "Reason session was shortened",
  "goal_areas.selected": "IEP goal area(s)",
  "goal_areas.other_text": "Goal area – Other",
  goals_addressed: "IEP goal or objective addressed",
  "goals_addressed.0.goal_text": "IEP goal or objective addressed",
  "goals_addressed.0.progress": "Progress toward goal",
  progress_after_break: "Progress – after a break",
  "activity_setting.selected": "Activity / setting",
  "activity_setting.description": "Describe the activity",
  "strategies_used.selected": "Strategies used",
  "strategies_used.other_text": "Strategy – Other",
  "support_given.types": "Support type",
  "support_given.degree": "Support degree",
  child_outcome: "Child's outcome",
  "child_outcome.accuracy_percent": "Accuracy %",
  "child_outcome.successes": "Successes (___ of ___)",
  "child_outcome.opportunities": "Opportunities",
  "child_response_engagement.selected": "Child response / engagement",
  "child_response_engagement.other_text": "Engagement – Other",
  "behavior.selected": "Behavior",
  "behavior.other_text": "Behavior – Other",
  "behavior.trigger": "Behavior – before (trigger)",
  "behavior.what_helped": "Behavior – what helped",
  "behavior.length": "Behavior – length",
  "behavior.intensity": "Behavior – intensity",
  collaboration_log: "Collaboration log",
  child_performance_narrative: "Child's performance / data",
  plan_for_next_session: "Plan for next session",
  endTime: "End time",
  startTime: "Start time",
};

/** Map a (possibly loose) field path from the AI onto a DOM anchor id that exists in the form. */
export function fieldAnchorId(path: string): string {
  const p = path.replace(/\[(\d+)\]/g, ".$1").replace(/^\.+/, "");
  // Collapse to the nearest known field
  let cur = p;
  while (cur && !(cur in FIELD_LABELS)) {
    const i = cur.lastIndexOf(".");
    if (i < 0) break;
    cur = cur.slice(0, i);
  }
  const known = cur in FIELD_LABELS ? cur : p.split(".")[0]!;
  // goals_addressed.N.* -> goals_addressed.N
  if (p === "goals_addressed") return "field-goals_addressed-0";
  const g = /^goals_addressed\.(\d+)(?:\.(\w+))?/.exec(p);
  if (g) return g[2] === "progress" ? `field-goals_addressed-${g[1]}-progress` : `field-goals_addressed-${g[1]}`;
  const c = /^collaboration_log\.(\d+)\.(\w+)/.exec(p);
  if (c) return `field-collaboration_log-${c[1]}-${c[2]}`;
  return `field-${known.replace(/\./g, "-")}`;
}

export function fieldLabel(path: string): string {
  const p = path.replace(/\[(\d+)\]/g, ".$1");
  if (FIELD_LABELS[p]) return FIELD_LABELS[p];
  const g = /^goals_addressed\.(\d+)\.(\w+)/.exec(p);
  if (g) {
    const n = Number(g[1]) + 1;
    return `${g[2] === "progress" ? "Progress toward goal" : "IEP goal"} #${n}`;
  }
  let cur = p;
  while (cur.includes(".")) {
    cur = cur.slice(0, cur.lastIndexOf("."));
    if (FIELD_LABELS[cur]) return FIELD_LABELS[cur];
  }
  return path.replace(/[_.]/g, " ");
}
