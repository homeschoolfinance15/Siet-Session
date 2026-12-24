import type { SessionNote } from "@/lib/schema/sessionNote";
import { showsSection, SIGNING_RULES, standardNoteForm, type NoteForm, type SigningRule } from "@/lib/schema/note-form";
import { timeToMinutes } from "@/lib/utils";

export type SessionHeader = {
  startTime: string;
  endTime: string;
  mandateMinutes: number | null;
  /** Used instead of mandateMinutes for indirect sessions, when the child has an indirect mandate. */
  indirectMinutes?: number | null;
};

export type SigningCheck = {
  /** Blocking problems, keyed by field path (matches FIELD_LABELS / form anchors). */
  errors: Record<string, string>;
  /** Allowed but must be confirmed before signing. */
  warnings: { path: string; message: string }[];
};

const blank = (s: string | null | undefined) => !s || !s.trim();

type Problem = { path: string; required: string; reminder: string };

/** The organization's rules (Settings → Session note). Each returns what's missing; the level decides what happens. */
const RULE_CHECKS: { [K in Exclude<SigningRule, "session_length">]: (n: SessionNote) => Problem[] } = {
  goal: (n) =>
    n.goals_addressed.some((g) => !blank(g.goal_text))
      ? []
      : [{ path: "goals_addressed.0.goal_text", required: "Enter the IEP goal or objective addressed", reminder: "The IEP goal or objective isn't entered." }],
  goal_areas: (n) => (n.goal_areas.selected.length ? [] : [{ path: "goal_areas.selected", required: "Choose a goal area", reminder: "No goal area is selected." }]),
  activity: (n) =>
    n.activity_setting.selected.length || !blank(n.activity_setting.description)
      ? []
      : [{ path: "activity_setting.selected", required: "Choose or describe the activity", reminder: "No activity is selected or described." }],
  strategies: (n) => (n.strategies_used.selected.length ? [] : [{ path: "strategies_used.selected", required: "Choose a strategy", reminder: "No strategy is selected." }]),
  support_types: (n) => (n.support_given.types.length ? [] : [{ path: "support_given.types", required: "Choose the type of support", reminder: "Support type isn't selected." }]),
  support_degree: (n) => (n.support_given.degree ? [] : [{ path: "support_given.degree", required: "Choose the degree of support", reminder: "Support degree isn't selected." }]),
  outcome: (n) =>
    n.child_outcome.accuracy_percent != null || (n.child_outcome.successes != null && n.child_outcome.opportunities != null)
      ? []
      : [{ path: "child_outcome", required: "Enter the accuracy, or successes out of opportunities", reminder: "Accuracy or successes isn't entered." }],
  engagement: (n) =>
    n.child_response_engagement.selected.length
      ? []
      : [{ path: "child_response_engagement.selected", required: "Choose how the child responded", reminder: "The child's response isn't selected." }],
  progress: (n) =>
    n.goals_addressed.flatMap((g, i) =>
      blank(g.goal_text) || g.progress
        ? []
        : [{ path: `goals_addressed.${i}.progress`, required: "Choose the progress toward the goal", reminder: "Progress toward the goal isn't selected." }],
    ),
  behavior: (n) => (n.behavior.selected.length ? [] : [{ path: "behavior.selected", required: "Choose a behavior", reminder: "Behavior isn't selected." }]),
  collaboration: (n) => (n.collaboration_log.length ? [] : [{ path: "collaboration_log", required: "Add a collaboration", reminder: "There are no collaborations." }]),
  collaboration_goals: (n) =>
    n.collaboration_log.flatMap((e, i, all) => {
      const which = all.length > 1 ? ` (collaboration #${i + 1})` : "";
      return e.goals.length
        ? []
        : [{ path: `collaboration_log.${i}.goals`, required: `Choose at least one goal you discussed${which}`, reminder: `The goals you discussed aren't chosen${which}.` }];
    }),
  performance: (n) =>
    blank(n.child_performance_narrative)
      ? [{ path: "child_performance_narrative", required: "Describe the child's performance", reminder: "The child's performance isn't described." }]
      : [],
  plan: (n) =>
    blank(n.plan_for_next_session) ? [{ path: "plan_for_next_session", required: "Enter the plan for next session", reminder: "The plan for next session isn't entered." }] : [],
};

/**
 * What must pass before a note can be signed. Pure and shared by the review UI (inline errors) and
 * the server (final check in the sign action). Checks that keep a note consistent always apply; the
 * rest follow the organization's rules, and only for sections that are shown.
 */
export function validateForSigning(note: SessionNote, header: SessionHeader, form: NoteForm = standardNoteForm()): SigningCheck {
  const errors: Record<string, string> = {};
  const warnings: { path: string; message: string }[] = [];
  const applyRules = (...ids: (keyof typeof RULE_CHECKS)[]) => {
    for (const id of ids) {
      const level = form.rules[id];
      if (level === "OFF" || !showsSection(form, SIGNING_RULES[id].section, note)) continue;
      for (const p of RULE_CHECKS[id](note)) {
        if (level === "REQUIRED") errors[p.path] = p.required;
        else warnings.push({ path: p.path, message: p.reminder });
      }
    }
  };

  const start = timeToMinutes(header.startTime);
  const end = timeToMinutes(header.endTime);
  if (start == null) errors.startTime = "Enter a start time";
  if (end == null) errors.endTime = "Enter an end time";
  if (start != null && end != null && end <= start) errors.endTime = "End time must be after start time";

  if (!note.session_type) errors.session_type = "Choose Direct or Indirect";
  if (!note.format.type) errors["format.type"] = "Choose Individual or Group";
  if (note.format.type === "group" && (note.format.group_size == null || note.format.group_size < 2)) {
    errors["format.group_size"] = "Enter the group size";
  }

  if (note.make_up_session.is_make_up) {
    if (!note.make_up_session.missed_session_date) errors["make_up_session.missed_session_date"] = "Enter the date of the missed session";
    if (!note.make_up_session.reason) errors["make_up_session.reason"] = "Choose the reason for the make-up";
  }

  if (note.session_shortened.is_shortened) {
    if (note.session_shortened.face_to_face_minutes == null) {
      errors["session_shortened.face_to_face_minutes"] = "Enter the face-to-face minutes";
    }
    if (blank(note.session_shortened.reason)) errors["session_shortened.reason"] = "A reason is required when the session was shortened";
  }

  applyRules("goal", "goal_areas", "activity", "strategies", "support_types", "support_degree", "outcome", "engagement", "progress", "behavior", "collaboration", "collaboration_goals");

  if (note.goal_areas.selected.includes("other") && blank(note.goal_areas.other_text)) {
    errors["goal_areas.other_text"] = "Describe the other goal area";
  }
  if (note.strategies_used.selected.includes("other") && blank(note.strategies_used.other_text)) {
    errors["strategies_used.other_text"] = "Describe the other strategy";
  }
  if (note.child_response_engagement.selected.includes("other") && blank(note.child_response_engagement.other_text)) {
    errors["child_response_engagement.other_text"] = "Describe the other response";
  }
  if (note.behavior.selected.includes("other") && blank(note.behavior.other_text)) {
    errors["behavior.other_text"] = "Describe the other behavior";
  }

  note.collaboration_log.forEach((e, i) => {
    const at = `collaboration_log.${i}`;
    const which = note.collaboration_log.length > 1 ? ` (collaboration #${i + 1})` : "";
    if (!e.with) errors[`${at}.with`] = `Choose who you communicated with${which}`;
    if (e.with === "related_provider" && !e.provider_type) errors[`${at}.provider_type`] = `Choose which related services provider${which}`;
    if (blank(e.description)) errors[`${at}.description`] = `Describe what you discussed${which}`;
  });

  applyRules("performance", "plan");

  const o = note.child_outcome;
  if (o.successes != null && o.opportunities != null && o.successes > o.opportunities) {
    errors["child_outcome.successes"] = "Successes can't be more than opportunities";
  }

  const mandateMinutes = (note.session_type === "indirect" && header.indirectMinutes) || header.mandateMinutes;
  if (form.rules.session_length !== "OFF" && start != null && end != null && end > start && mandateMinutes && !note.session_shortened.is_shortened) {
    const dur = end - start;
    if (dur !== mandateMinutes) {
      const message = `Session length is ${dur} min but the IEP mandate is ${mandateMinutes} min, and "Session shortened" isn't checked.`;
      if (form.rules.session_length === "REQUIRED") errors["session_shortened.is_shortened"] = message;
      else warnings.push({ path: "session_shortened.is_shortened", message });
    }
  }

  return { errors, warnings };
}
