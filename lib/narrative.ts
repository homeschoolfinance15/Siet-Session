/**
 * Builds a session narrative from the filled-in form, with plain rules (no AI / LLM).
 * The same form always gives the same text. The teacher reviews, edits and approves it; it's
 * stored with the session and printed as the last section of the note's PDF when signed.
 */
import { DEFAULT_TERMS, withArticle } from "./org-defaults";
import type { SessionNote } from "./schema/sessionNote";
import { choiceLabel, hasStandardLabel, standardNoteForm, type ChoiceList, type NoteForm } from "./schema/note-form";
import { MAKE_UP_REASON_LABELS } from "./schema/labels";

export type NarrativeContext = {
  /** The child's first name. Falls back to "the child". */
  childName?: string | null;
  /** Session length in minutes, from start and end time. */
  minutes?: number | null;
  /** What the organization calls its teachers. Falls back to "SEIT". */
  staffTerm?: string | null;
  /** The organization's wording for the choices. Falls back to the standard form. */
  form?: NoteForm;
};

/** "a", "a and b", "a, b and c" */
export function joinList(items: string[]): string {
  const xs = items.map((s) => s.trim()).filter(Boolean);
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** Label text in the middle of a sentence ("Circle / whole group" → "circle / whole group"). Abbreviations stay as they are. */
const lower = (label: string) => (/^[A-Z]{2}/.test(label) ? label : label.replace(/^(\w)/, (c) => c.toLowerCase()));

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

export function generateNarrative(note: SessionNote, ctx: NarrativeContext = {}): string {
  const first = clean(ctx.childName);
  const Name = first || "The child";
  const name = first || "the child";
  const possessive = first ? `${first}'${first.endsWith("s") ? "" : "s"}` : "the child's";
  const paragraphs: string[][] = [];
  const staff = clean(ctx.staffTerm) || DEFAULT_TERMS.staffTerm;
  const form = ctx.form ?? standardNoteForm(staff);
  const word = (list: ChoiceList, value: string) => lower(choiceLabel(form, list, value));
  /** The chosen options, with "other" replaced by the teacher's own text (or dropped). */
  const words = (list: ChoiceList, selected: string[], otherText?: string | null) =>
    selected.map((v) => (v === "other" ? clean(otherText) : word(list, v))).filter(Boolean);

  // ----- Session context -----
  const context: string[] = [];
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
    context.push(sentence(`Progress was reviewed following a break due to ${word("progress_after_break", note.progress_after_break)}`));
  }
  paragraphs.push(context);

  // ----- Activities, goal areas and goals -----
  const goalsPara: string[] = [];
  const activities = words("activities", note.activity_setting.selected);
  if (activities.length) goalsPara.push(sentence(`The session took place during ${joinList(activities)}`));
  if (clean(note.activity_setting.description)) goalsPara.push(sentence(clean(note.activity_setting.description)));

  const areas = words("goal_areas", note.goal_areas.selected, note.goal_areas.other_text);
  if (areas.length) goalsPara.push(sentence(`Instruction targeted ${joinList(areas)} skills`));

  for (const g of note.goals_addressed) {
    const text = clean(g.goal_text).replace(/[.]+$/, "");
    if (!text) continue;
    const goal = `Toward the goal "${text}"`;
    // The sentences below fit the standard choices; an organization's own wording is quoted instead.
    if (g.progress && !hasStandardLabel(form, "progress", g.progress)) {
      goalsPara.push(sentence(`${goal}, progress was recorded as "${choiceLabel(form, "progress", g.progress)}"`));
      continue;
    }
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
  const strategies = words("strategies", note.strategies_used.selected, note.strategies_used.other_text);
  if (strategies.length) supportPara.push(sentence(`The ${staff} used ${joinList(strategies)} to support learning`));

  const supportTypes = words("support_types", note.support_given.types);
  const degree = note.support_given.degree;
  if (degree === "independent" && hasStandardLabel(form, "support_degrees", degree)) {
    supportPara.push(sentence(`${Name} performed independently${supportTypes.length ? `, with occasional ${joinList(supportTypes)} cues` : ""}`));
  } else if (degree) {
    supportPara.push(
      sentence(`${Name} required ${word("support_degrees", degree)} support${supportTypes.length ? `, including ${joinList(supportTypes)} prompts` : ""}`),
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
  const engagementPhrases: Record<string, string> = {
    fully_engaged: "was fully engaged",
    engaged_with_support: "was engaged with support",
    brief_attention: "showed brief attention",
    needed_frequent_redirection: "needed frequent redirection",
    resistant_refused: "was resistant and at times refused to participate",
    tired_unwell: "appeared tired or unwell",
  };
  const engagement = note.child_response_engagement.selected
    .map((e) => {
      if (e === "other") return clean(note.child_response_engagement.other_text);
      const phrase = hasStandardLabel(form, "engagement", e) ? engagementPhrases[e] : undefined;
      return phrase ?? `had this response: ${word("engagement", e)}`;
    })
    .filter(Boolean);
  if (engagement.length) behaviorPara.push(sentence(`During the session, ${name} ${joinList(engagement)}`));

  const sel = note.behavior.selected;
  const concerns = sel.filter((b) => b !== "no_concerns" && b !== "redirected_easily");
  if (sel.includes("no_concerns") && concerns.length === 0) behaviorPara.push("No behavioral concerns were noted.");
  if (concerns.length) {
    const list = words("behaviors", concerns, note.behavior.other_text);
    const trigger = clean(note.behavior.trigger).replace(/[.]+$/, "");
    const details = [
      note.behavior.length ? `lasting ${word("behavior_lengths", note.behavior.length)}` : "",
      note.behavior.intensity ? `${word("intensities", note.behavior.intensity)} intensity` : "",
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
    const standard = !!e.with && hasStandardLabel(form, "collab_with", e.with);
    let who = e.with ? `the ${word("collab_with", e.with)}` : "the team";
    if (e.with === "teacher" && standard) who = "the classroom teacher";
    if (e.with === "school_personnel" && standard) who = "other school personnel";
    if (e.with === "related_provider" && e.provider_type) who = `the ${word("related_providers", e.provider_type)}`;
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
