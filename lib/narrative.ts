/**
 * Builds a session narrative from the filled-in form, with plain rules (no AI / LLM).
 * The same form always gives the same text. The teacher reviews, edits and approves it; it's
 * stored with the session and printed as the last section of the note's PDF when signed.
 */
import { DEFAULT_TERMS, withArticle } from "./org-defaults";
import type { SessionNote } from "./schema/sessionNote";
import {
  ACTIVITY_LABELS,
  BEHAVIOR_LABELS,
  BEHAVIOR_LENGTH_LABELS,
  COLLAB_LOG_WITH_LABELS,
  GOAL_AREA_LABELS,
  INTENSITY_LABELS,
  MAKE_UP_REASON_LABELS,
  PROGRESS_AFTER_BREAK_LABELS,
  RELATED_PROVIDER_LABELS,
  STRATEGY_LABELS,
  SUPPORT_DEGREE_LABELS,
  SUPPORT_TYPE_LABELS,
} from "./schema/labels";

export type NarrativeContext = {
  /** The child's first name. Falls back to "the child". */
  childName?: string | null;
  /** Session length in minutes, from start and end time. */
  minutes?: number | null;
  /** What the organization calls its teachers. Falls back to "SEIT". */
  staffTerm?: string | null;
};

/** "a", "a and b", "a, b and c" */
export function joinList(items: string[]): string {
  const xs = items.map((s) => s.trim()).filter(Boolean);
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** Label text in the middle of a sentence ("Circle / whole group" → "circle / whole group"). */
const lower = (label: string) => label.replace(/^(\w)/, (c) => c.toLowerCase()).replace(/\bseit\b/gi, "SEIT");

/** Trims, capitalizes the first letter and ends with a period. */
export function sentence(text: string): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (!t) return "";
  const capped = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]["')\]]?$/.test(capped) ? capped : `${capped}.`;
}

const clean = (v: string | null | undefined) => (v ?? "").trim();

function formatDate(iso: string | null): string | null {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : null;
}

/** Replaces the "other" option with the teacher's own text (or drops it). */
function withOther<T extends string>(selected: T[], labels: Record<T, string>, otherText: string | null | undefined): string[] {
  return selected
    .map((v) => (v === "other" ? clean(otherText) : lower(labels[v])))
    .filter(Boolean);
}

export function generateNarrative(note: SessionNote, ctx: NarrativeContext = {}): string {
  const first = clean(ctx.childName);
  const Name = first || "The child";
  const name = first || "the child";
  const possessive = first ? `${first}'${first.endsWith("s") ? "" : "s"}` : "the child's";
  const paragraphs: string[][] = [];

  // ----- Session context -----
  const context: string[] = [];
  const staff = clean(ctx.staffTerm) || DEFAULT_TERMS.staffTerm;
  let opening = `${Name} received ${note.session_type ? `${note.session_type === "indirect" ? "an" : "a"} ${note.session_type} ${staff}` : withArticle(staff)} session`;
  if (note.format.type === "individual") opening += " on an individual basis";
  if (note.format.type === "group") opening += note.format.group_size ? ` in a group of ${note.format.group_size} children` : " in a small group";
  if (ctx.minutes && ctx.minutes > 0 && !note.session_shortened.is_shortened) opening += ` lasting ${ctx.minutes} minutes`;
  context.push(sentence(opening));

  if (note.make_up_session.is_make_up) {
    const missed = formatDate(note.make_up_session.missed_session_date);
    const reason = note.make_up_session.reason ? lower(MAKE_UP_REASON_LABELS[note.make_up_session.reason]) : null;
    context.push(
      sentence(`This was a make-up session${missed ? ` for the session missed on ${missed}` : ""}${reason ? ` due to ${reason}` : ""}`),
    );
  }
  if (note.session_shortened.is_shortened) {
    const mins = note.session_shortened.face_to_face_minutes;
    const why = clean(note.session_shortened.reason);
    context.push(
      sentence(`The session was shortened${mins != null ? ` to ${mins} minutes of face-to-face time` : ""}${why ? ` because ${why.replace(/[.]+$/, "")}` : ""}`),
    );
  }
  if (note.progress_after_break && note.progress_after_break !== "not_applicable") {
    context.push(sentence(`Progress was reviewed following a break due to ${lower(PROGRESS_AFTER_BREAK_LABELS[note.progress_after_break])}`));
  }
  paragraphs.push(context);

  // ----- Activities, goal areas and goals -----
  const goalsPara: string[] = [];
  const activities = note.activity_setting.selected.map((a) => lower(ACTIVITY_LABELS[a]));
  if (activities.length) goalsPara.push(sentence(`The session took place during ${joinList(activities)}`));
  if (clean(note.activity_setting.description)) goalsPara.push(sentence(clean(note.activity_setting.description)));

  const areas = withOther(note.goal_areas.selected, GOAL_AREA_LABELS, note.goal_areas.other_text);
  if (areas.length) goalsPara.push(sentence(`Instruction targeted ${joinList(areas)} skills`));

  for (const g of note.goals_addressed) {
    const text = clean(g.goal_text).replace(/[.]+$/, "");
    if (!text) continue;
    const goal = `Toward the goal "${text}"`;
    switch (g.progress) {
      case "mastered":
        goalsPara.push(sentence(`${goal}, ${name} demonstrated mastery`));
        break;
      case "evident":
        goalsPara.push(sentence(`${goal}, ${name} showed evident progress`));
        break;
      case "emerging":
        goalsPara.push(sentence(`${goal}, ${possessive} skills are emerging`));
        break;
      case "not_yet_observed":
        goalsPara.push(sentence(`${goal}, progress was not yet observed`));
        break;
      case "regression_noted":
        goalsPara.push(sentence(`${goal}, regression was noted`));
        break;
      default:
        goalsPara.push(sentence(`The ${staff} addressed the goal "${text}"`));
    }
  }
  paragraphs.push(goalsPara);

  // ----- Strategies, support and outcome -----
  const supportPara: string[] = [];
  const strategies = withOther(note.strategies_used.selected, STRATEGY_LABELS, note.strategies_used.other_text);
  if (strategies.length) supportPara.push(sentence(`The ${staff} used ${joinList(strategies)} to support learning`));

  const supportTypes = note.support_given.types.map((t) => lower(SUPPORT_TYPE_LABELS[t]));
  const degree = note.support_given.degree;
  if (degree === "independent") {
    supportPara.push(sentence(`${Name} performed independently${supportTypes.length ? `, with occasional ${joinList(supportTypes)} cues` : ""}`));
  } else if (degree) {
    supportPara.push(
      sentence(`${Name} required ${lower(SUPPORT_DEGREE_LABELS[degree])} support${supportTypes.length ? `, including ${joinList(supportTypes)} prompts` : ""}`),
    );
  } else if (supportTypes.length) {
    supportPara.push(sentence(`Support provided included ${joinList(supportTypes)} prompts`));
  }

  const { successes, opportunities, accuracy_percent } = note.child_outcome;
  if (successes != null && opportunities != null && opportunities > 0) {
    const pct = accuracy_percent ?? Math.round((successes / opportunities) * 100);
    supportPara.push(sentence(`${Name} responded correctly in ${successes} of ${opportunities} opportunities (${pct}% accuracy)`));
  } else if (accuracy_percent != null) {
    supportPara.push(sentence(`${Name} achieved ${accuracy_percent}% accuracy`));
  }
  paragraphs.push(supportPara);

  // ----- Engagement and behavior -----
  const behaviorPara: string[] = [];
  const engagementPhrases: Record<(typeof note.child_response_engagement.selected)[number], string> = {
    fully_engaged: "was fully engaged",
    engaged_with_support: "was engaged with support",
    brief_attention: "showed brief attention",
    needed_frequent_redirection: "needed frequent redirection",
    resistant_refused: "was resistant and at times refused to participate",
    tired_unwell: "appeared tired or unwell",
    other: "",
  };
  const engagement = note.child_response_engagement.selected
    .map((e) => (e === "other" ? clean(note.child_response_engagement.other_text) : engagementPhrases[e]))
    .filter(Boolean);
  if (engagement.length) behaviorPara.push(sentence(`During the session, ${name} ${joinList(engagement)}`));

  const sel = note.behavior.selected;
  const concerns = sel.filter((b) => b !== "no_concerns" && b !== "redirected_easily");
  if (sel.includes("no_concerns") && concerns.length === 0) behaviorPara.push("No behavioral concerns were noted.");
  if (concerns.length) {
    const list = withOther(concerns, BEHAVIOR_LABELS, note.behavior.other_text);
    const trigger = clean(note.behavior.trigger).replace(/[.]+$/, "");
    const details = [
      note.behavior.length ? `lasting ${lower(BEHAVIOR_LENGTH_LABELS[note.behavior.length])}` : "",
      note.behavior.intensity ? `${lower(INTENSITY_LABELS[note.behavior.intensity])} intensity` : "",
    ].filter(Boolean);
    let s = `${Name} displayed ${joinList(list.length ? list : ["challenging behavior"])}`;
    if (trigger) s += `, triggered by ${trigger}`;
    if (details.length) s += ` (${details.join(", ")})`;
    behaviorPara.push(sentence(s));
    if (clean(note.behavior.what_helped)) behaviorPara.push(sentence(`What helped: ${clean(note.behavior.what_helped)}`));
  }
  if (sel.includes("redirected_easily")) behaviorPara.push(sentence(`${Name} was redirected easily`));
  paragraphs.push(behaviorPara);

  // ----- Collaboration -----
  const collabPara: string[] = [];
  for (const e of note.collaboration_log) {
    const who =
      e.with === "teacher"
        ? "the classroom teacher"
        : e.with === "school_personnel"
          ? "other school personnel"
          : e.with === "related_provider" && e.provider_type
            ? `the ${lower(RELATED_PROVIDER_LABELS[e.provider_type])}`
            : e.with
              ? `the ${lower(COLLAB_LOG_WITH_LABELS[e.with])}`
              : "the team";
    const goals = e.goals.map((g) => `"${clean(g.goal_text).replace(/[.\s]+$/, "")}"`);
    collabPara.push(sentence(`The ${staff} collaborated with ${who}${goals.length ? ` regarding the goal${goals.length > 1 ? "s" : ""} ${joinList(goals)}` : ""}`));
    if (clean(e.description)) collabPara.push(sentence(clean(e.description)));
  }
  paragraphs.push(collabPara);

  return paragraphs
    .map((p) => p.filter(Boolean).join(" "))
    .filter(Boolean)
    .join("\n\n");
}

/** True when the form has enough answers for a useful narrative (more than the opening line). */
export function hasNarrativeContent(note: SessionNote): boolean {
  return (
    note.activity_setting.selected.length > 0 ||
    note.goal_areas.selected.length > 0 ||
    note.goals_addressed.some((g) => clean(g.goal_text)) ||
    note.strategies_used.selected.length > 0 ||
    note.support_given.types.length > 0 ||
    !!note.support_given.degree ||
    note.child_outcome.accuracy_percent != null ||
    note.child_outcome.successes != null ||
    note.child_response_engagement.selected.length > 0 ||
    note.behavior.selected.length > 0 ||
    note.collaboration_log.length > 0
  );
}
