import type { SessionNote } from "./sessionNote";

/** Leaf field paths of a note (the granularity used for AI highlights & validation). */
export function noteLeafPaths(note: SessionNote): string[] {
  const paths = [
    "session_type",
    "format.type",
    "format.group_size",
    "make_up_session.is_make_up",
    "make_up_session.missed_session_date",
    "make_up_session.reason",
    "session_shortened.is_shortened",
    "session_shortened.face_to_face_minutes",
    "session_shortened.reason",
    "goal_areas.selected",
    "goal_areas.other_text",
    "progress_after_break",
    "activity_setting.selected",
    "activity_setting.description",
    "strategies_used.selected",
    "strategies_used.other_text",
    "support_given.types",
    "support_given.degree",
    "child_outcome.accuracy_percent",
    "child_outcome.successes",
    "child_outcome.opportunities",
    "child_response_engagement.selected",
    "child_response_engagement.other_text",
    "behavior.selected",
    "behavior.other_text",
    "behavior.trigger",
    "behavior.what_helped",
    "behavior.length",
    "behavior.intensity",
    "collaboration.occurred",
    "collaboration.with",
    "collaboration.topics",
    "collaboration.details",
    "child_performance_narrative",
    "plan_for_next_session",
  ];
  note.goals_addressed.forEach((_, i) => {
    paths.push(`goals_addressed.${i}.goal_text`, `goals_addressed.${i}.progress`);
  });
  return paths;
}

export function getIn(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const k of path.split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** Immutable set by dotted path (numeric segments index arrays). */
export function setIn<T>(obj: T, path: string, value: unknown): T {
  const keys = path.split(".");
  const clone = (v: unknown): Record<string, unknown> | unknown[] =>
    Array.isArray(v) ? [...v] : { ...(v as Record<string, unknown>) };
  const root = clone(obj) as Record<string, unknown>;
  let cur: Record<string, unknown> = root;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i]!;
    cur[k] = clone(cur[k]);
    cur = cur[k] as Record<string, unknown>;
  }
  cur[keys[keys.length - 1]!] = value;
  return root as T;
}

/** Whether a value counts as "filled" (for AI highlights and the missing-fields checklist). */
export function isFilled(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "boolean") return v; // false is the default for the Yes toggles
  return true;
}

/** Remove highlight entries affected by a change at `path`. */
export function clearAiPaths(ai: string[], path: string): string[] {
  return ai.filter((p) => !(p === path || p.startsWith(path + ".") || path.startsWith(p + ".")));
}
