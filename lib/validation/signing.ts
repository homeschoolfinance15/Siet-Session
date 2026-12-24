import type { SessionNote } from "@/lib/schema/sessionNote";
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

/**
 * Rules that must pass before a note can be signed (spec §7). Pure and shared by
 * the review UI (inline errors) and the server (final check in the sign action).
 */
export function validateForSigning(note: SessionNote, header: SessionHeader): SigningCheck {
  const errors: Record<string, string> = {};
  const warnings: { path: string; message: string }[] = [];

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

  const goalsWithText = note.goals_addressed.filter((g) => !blank(g.goal_text));
  if (goalsWithText.length === 0) errors["goals_addressed.0.goal_text"] = "Enter the IEP goal or objective addressed";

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
    if (e.goals.length === 0) errors[`${at}.goals`] = `Choose at least one goal you discussed${which}`;
    if (blank(e.description)) errors[`${at}.description`] = `Describe what you discussed${which}`;
  });

  if (blank(note.child_performance_narrative)) {
    errors.child_performance_narrative = "Describe the child's performance";
  }

  const o = note.child_outcome;
  if (o.successes != null && o.opportunities != null && o.successes > o.opportunities) {
    errors["child_outcome.successes"] = "Successes can't be more than opportunities";
  }

  // ---- soft warnings ----
  note.goals_addressed.forEach((g, i) => {
    if (!blank(g.goal_text) && !g.progress) {
      warnings.push({ path: `goals_addressed.${i}.progress`, message: "Progress toward the goal isn't selected." });
    }
  });
  if (!note.support_given.degree) {
    warnings.push({ path: "support_given.degree", message: "Support degree isn't selected." });
  }
  const mandateMinutes = (note.session_type === "indirect" && header.indirectMinutes) || header.mandateMinutes;
  if (start != null && end != null && end > start && mandateMinutes && !note.session_shortened.is_shortened) {
    const dur = end - start;
    if (dur !== mandateMinutes) {
      warnings.push({
        path: "session_shortened.is_shortened",
        message: `Session length is ${dur} min but the IEP mandate is ${mandateMinutes} min, and "Session shortened" isn't checked.`,
      });
    }
  }

  return { errors, warnings };
}
