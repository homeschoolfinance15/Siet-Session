/**
 * The organization's version of the session note: wording, sections, choices and signing rules.
 * Settings store only what differs from the standard form (see `packNoteForm`). Shared by the
 * editor, the signing check, the narrative, the AI and the PDF.
 */
import { z } from "zod";
import {
  ACTIVITY_LABELS,
  BEHAVIOR_LABELS,
  BEHAVIOR_LENGTH_LABELS,
  COLLAB_LOG_WITH_LABELS,
  ENGAGEMENT_LABELS,
  GOAL_AREA_LABELS,
  INTENSITY_LABELS,
  PROGRESS_AFTER_BREAK_LABELS,
  PROGRESS_LABELS,
  RELATED_PROVIDER_LABELS,
  SECTION_LABELS,
  STRATEGY_LABELS,
  SUPPORT_DEGREE_LABELS,
  SUPPORT_TYPE_LABELS,
  fieldLabel,
} from "./labels";
import { CHOICE_PATTERN, type SessionNote } from "./sessionNote";
import { DEFAULT_TERMS } from "@/lib/org-defaults";

/** Every list of choices an organization can change. The keys of `labels` are the standard choices, in order. */
export const CHOICE_LISTS = {
  goal_areas: { name: "Goal areas", labels: GOAL_AREA_LABELS },
  activities: { name: "Activities and settings", labels: ACTIVITY_LABELS },
  strategies: { name: "Strategies", labels: STRATEGY_LABELS },
  support_types: { name: "Type of support", labels: SUPPORT_TYPE_LABELS },
  support_degrees: { name: "Degree of support", labels: SUPPORT_DEGREE_LABELS },
  engagement: { name: "Responses", labels: ENGAGEMENT_LABELS },
  progress: { name: "Progress", labels: PROGRESS_LABELS },
  progress_after_break: { name: "After a break", labels: PROGRESS_AFTER_BREAK_LABELS },
  behaviors: { name: "Behaviors", labels: BEHAVIOR_LABELS },
  behavior_lengths: { name: "Length", labels: BEHAVIOR_LENGTH_LABELS },
  intensities: { name: "Intensity", labels: INTENSITY_LABELS },
  collab_with: { name: "Who the teacher spoke with", labels: COLLAB_LOG_WITH_LABELS },
  related_providers: { name: "Related services providers", labels: RELATED_PROVIDER_LABELS },
} as const satisfies Record<string, { name: string; labels: Record<string, string> }>;

export type ChoiceList = keyof typeof CHOICE_LISTS;
export const CHOICE_LIST_IDS = Object.keys(CHOICE_LISTS) as ChoiceList[];

const filled = (s: string | null | undefined) => !!s?.trim();

/** The sections, in the order they are printed, with their lists and what counts as an answer. */
export const NOTE_SECTIONS = {
  goal_areas: {
    lists: ["goal_areas"],
    answered: (n) => n.goal_areas.selected.length > 0 || n.goals_addressed.some((g) => filled(g.goal_text)),
  },
  activity_setting: { lists: ["activities"], answered: (n) => n.activity_setting.selected.length > 0 || filled(n.activity_setting.description) },
  strategies_used: { lists: ["strategies"], answered: (n) => n.strategies_used.selected.length > 0 },
  support_given: { lists: ["support_types", "support_degrees"], answered: (n) => n.support_given.types.length > 0 || !!n.support_given.degree },
  child_outcome: { lists: [], answered: (n) => Object.values(n.child_outcome).some((v) => v != null) },
  child_response_engagement: { lists: ["engagement"], answered: (n) => n.child_response_engagement.selected.length > 0 },
  progress: { lists: ["progress", "progress_after_break"], answered: (n) => !!n.progress_after_break || n.goals_addressed.some((g) => g.progress) },
  behavior: {
    lists: ["behaviors", "behavior_lengths", "intensities"],
    answered: (n) => n.behavior.selected.length > 0 || [n.behavior.trigger, n.behavior.what_helped, n.behavior.length, n.behavior.intensity].some(filled),
  },
  collaboration_log: { lists: ["collab_with", "related_providers"], answered: (n) => n.collaboration_log.length > 0 },
  child_performance_narrative: { lists: [], answered: (n) => filled(n.child_performance_narrative) },
  plan_for_next_session: { lists: [], answered: (n) => filled(n.plan_for_next_session) },
} as const satisfies Record<string, { lists: readonly ChoiceList[]; answered: (n: SessionNote) => boolean }>;

export type NoteSectionId = keyof typeof NOTE_SECTIONS;
export const NOTE_SECTION_IDS = Object.keys(NOTE_SECTIONS) as NoteSectionId[];
/** The goal is what the rest of the note refers to, so its section can't be hidden. */
export const REQUIRED_SECTION: NoteSectionId = "goal_areas";

export const RULE_LEVELS = ["REQUIRED", "REMINDER", "OFF"] as const;
export type RuleLevel = (typeof RULE_LEVELS)[number];

/** Where each list is stored in a note. `*` stands for every item of an array. */
export const CHOICE_FIELDS: Record<ChoiceList, string> = {
  goal_areas: "goal_areas.selected",
  activities: "activity_setting.selected",
  strategies: "strategies_used.selected",
  support_types: "support_given.types",
  support_degrees: "support_given.degree",
  engagement: "child_response_engagement.selected",
  progress: "goals_addressed.*.progress",
  progress_after_break: "progress_after_break",
  behaviors: "behavior.selected",
  behavior_lengths: "behavior.length",
  intensities: "behavior.intensity",
  collab_with: "collaboration_log.*.with",
  related_providers: "collaboration_log.*.provider_type",
};

/** What an organization can require before signing. Order is the order problems are listed in. */
export const SIGNING_RULES = {
  goal: { section: "goal_areas", name: "The goal worked on", level: "REQUIRED" },
  goal_areas: { section: "goal_areas", name: "A goal area", level: "OFF" },
  activity: { section: "activity_setting", name: "An activity or setting", level: "OFF" },
  strategies: { section: "strategies_used", name: "A strategy", level: "OFF" },
  support_types: { section: "support_given", name: "Type of support", level: "OFF" },
  support_degree: { section: "support_given", name: "Degree of support", level: "REMINDER" },
  outcome: { section: "child_outcome", name: "Accuracy or successes", level: "OFF" },
  engagement: { section: "child_response_engagement", name: "The child's response", level: "OFF" },
  progress: { section: "progress", name: "Progress for each goal", level: "REMINDER" },
  behavior: { section: "behavior", name: "Behavior", level: "OFF" },
  collaboration: { section: "collaboration_log", name: "At least one collaboration", level: "OFF" },
  collaboration_goals: { section: "collaboration_log", name: "The goals discussed in each collaboration", level: "REQUIRED" },
  performance: { section: "child_performance_narrative", name: "The child's performance", level: "REQUIRED" },
  plan: { section: "plan_for_next_session", name: "The plan for next session", level: "OFF" },
  session_length: { section: null, name: "Session length matches the IEP mandate", level: "REMINDER" },
} as const satisfies Record<string, { section: NoteSectionId | null; name: string; level: RuleLevel }>;

export type SigningRule = keyof typeof SIGNING_RULES;
export const SIGNING_RULE_IDS = Object.keys(SIGNING_RULES) as SigningRule[];

export type NoteChoice = { value: string; label: string; hidden: boolean };
export type NoteForm = {
  /** Printed after the organization's name. Blank means "<teacher title> Session Note". */
  title: string;
  /** Printed under the title, after the address. */
  subtitle: string;
  /** What the teacher agrees to when signing. Also printed under the signature. */
  certification: string;
  /** Printed after the certification. */
  footer: string;
  sections: Record<NoteSectionId, { title: string; caption: string; hidden: boolean }>;
  choices: Record<ChoiceList, NoteChoice[]>;
  rules: Record<SigningRule, RuleLevel>;
};

export const MAX_CHOICES = 30;
const line = (max: number) => z.string().trim().max(max);
const choiceSchema = z.object({ value: z.string().regex(CHOICE_PATTERN), label: line(40).min(1, "Enter a name for every choice.").optional(), hidden: z.boolean().optional() });
const sectionSchema = z.object({ title: line(40).min(1, "Enter a name for every section.").optional(), caption: line(120).optional(), hidden: z.boolean().optional() });

const texts = {
  title: line(60).optional(),
  subtitle: line(80).optional(),
  certification: line(300).min(10, "Enter what the teacher certifies when signing.").optional(),
  footer: line(400).optional(),
};

/** What's stored in AppSettings.noteForm and Session.noteForm. Anything left out is standard. */
export const storedNoteFormSchema = z.object({
  ...texts,
  sections: z.partialRecord(z.enum(NOTE_SECTION_IDS), sectionSchema).optional(),
  choices: z.partialRecord(z.enum(CHOICE_LIST_IDS), z.array(choiceSchema).max(MAX_CHOICES * 3)).optional(),
  rules: z.partialRecord(z.enum(SIGNING_RULE_IDS), z.enum(RULE_LEVELS)).optional(),
});
export type StoredNoteForm = z.infer<typeof storedNoteFormSchema>;

const mapKeys = <K extends string, V>(keys: readonly K[], fn: (k: K) => V) => Object.fromEntries(keys.map((k) => [k, fn(k)])) as Record<K, V>;

export function standardNoteForm(staffTerm: string = DEFAULT_TERMS.staffTerm): NoteForm {
  return {
    title: "",
    subtitle: "One note for every direct session",
    certification: "I certify that I provided this session as recorded.",
    footer: "Keep the original note in the child's file. Each note should name one IEP goal, the activity, the support you gave, and how the child did.",
    sections: mapKeys(NOTE_SECTION_IDS, (id) => ({ ...SECTION_LABELS[id], hidden: false })),
    choices: mapKeys(CHOICE_LIST_IDS, (id) =>
      Object.entries(CHOICE_LISTS[id].labels).map(([value, label]) => ({ value, label: value === "seit_absence" ? `${staffTerm} absence` : label, hidden: false })),
    ),
    rules: mapKeys(SIGNING_RULE_IDS, (id) => SIGNING_RULES[id].level),
  };
}

/** "Other" has its own text box, so it always comes last. */
const otherLast = (list: NoteChoice[]) => [...list.filter((c) => c.value !== "other"), ...list.filter((c) => c.value === "other")];

/** Fills in the standard form around what's stored. Bad stored data never blocks a note: it falls back to standard. */
export function resolveNoteForm(stored: unknown, staffTerm: string = DEFAULT_TERMS.staffTerm): NoteForm {
  const std = standardNoteForm(staffTerm);
  if (stored == null) return std;
  const parsed = storedNoteFormSchema.safeParse(stored);
  if (!parsed.success) {
    console.error("[note-form] stored settings can't be read; using the standard form", parsed.error.issues.slice(0, 3));
    return std;
  }
  const s = parsed.data;
  return {
    title: s.title ?? std.title,
    subtitle: s.subtitle ?? std.subtitle,
    certification: s.certification ?? std.certification,
    footer: s.footer ?? std.footer,
    sections: mapKeys(NOTE_SECTION_IDS, (id) => {
      const x = s.sections?.[id];
      return {
        title: x?.title ?? std.sections[id].title,
        caption: x?.caption ?? std.sections[id].caption,
        hidden: id !== REQUIRED_SECTION && (x?.hidden ?? false),
      };
    }),
    choices: mapKeys(CHOICE_LIST_IDS, (id) => {
      const saved = s.choices?.[id];
      if (!saved) return std.choices[id];
      const standard = new Map(std.choices[id].map((c) => [c.value, c]));
      const list = saved.map((c) => ({ value: c.value, label: c.label ?? standard.get(c.value)?.label ?? choiceFallback(c.value), hidden: c.hidden ?? false }));
      const seen = new Set(list.map((c) => c.value));
      return otherLast([...list, ...std.choices[id].filter((c) => !seen.has(c.value))]);
    }),
    rules: mapKeys(SIGNING_RULE_IDS, (id) => s.rules?.[id] ?? std.rules[id]),
  };
}

/** Keeps only what differs from the standard form, so later changes to the standard still reach everyone. */
export function packNoteForm(form: NoteForm, staffTerm: string): StoredNoteForm {
  const std = standardNoteForm(staffTerm);
  const out: StoredNoteForm = {};
  for (const k of ["title", "subtitle", "certification", "footer"] as const) if (form[k] !== std[k]) out[k] = form[k];
  for (const id of NOTE_SECTION_IDS) {
    const [a, b] = [form.sections[id], std.sections[id]];
    const diff = { ...(a.title !== b.title && { title: a.title }), ...(a.caption !== b.caption && { caption: a.caption }), ...(a.hidden && { hidden: true }) };
    if (Object.keys(diff).length) (out.sections ??= {})[id] = diff;
  }
  for (const id of CHOICE_LIST_IDS) {
    if (JSON.stringify(form.choices[id]) === JSON.stringify(std.choices[id])) continue;
    const labels = new Map(std.choices[id].map((c) => [c.value, c.label]));
    (out.choices ??= {})[id] = form.choices[id].map((c) => ({ value: c.value, ...(labels.get(c.value) !== c.label && { label: c.label }), ...(c.hidden && { hidden: true }) }));
  }
  for (const id of SIGNING_RULE_IDS) if (form.rules[id] !== std.rules[id]) (out.rules ??= {})[id] = form.rules[id];
  return out;
}

// ---------- Reading a form ----------

const choiceFallback = (value: string) => value.replace(/^custom_/, "").replace(/_/g, " ");

export function choiceLabel(form: NoteForm, list: ChoiceList, value: string): string {
  return form.choices[list].find((c) => c.value === value)?.label ?? choiceFallback(value);
}

/** The choices to show: the visible ones, plus any this note already uses. */
export function shownChoices(form: NoteForm, list: ChoiceList, used: readonly (string | null)[] = []): NoteChoice[] {
  const known = form.choices[list];
  const unknown = used.filter((v): v is string => !!v && !known.some((c) => c.value === v)).map((value) => ({ value, label: choiceFallback(value), hidden: true }));
  return otherLast([...known.filter((c) => !c.hidden || used.includes(c.value)), ...unknown]);
}

/** True when the choice still has its standard wording, so sentences written for it still fit. */
export function hasStandardLabel(form: NoteForm, list: ChoiceList, value: string): boolean {
  return (CHOICE_LISTS[list].labels as Record<string, string>)[value] === choiceLabel(form, list, value);
}

/** True while the list shows exactly the standard choices in the standard order. */
export function hasStandardChoices(form: NoteForm, list: ChoiceList): boolean {
  const shown = form.choices[list].filter((c) => !c.hidden).map((c) => c.value);
  return shown.join() === Object.keys(CHOICE_LISTS[list].labels).join();
}

/** A hidden section still shows on a note that already has answers in it. */
export function showsSection(form: NoteForm, id: NoteSectionId, note: SessionNote): boolean {
  return !form.sections[id].hidden || NOTE_SECTIONS[id].answered(note);
}

/** The section a field belongs to, or null for the session details at the top. */
export function sectionOfField(path: string): NoteSectionId | null {
  if (/^goals_addressed(\.\d+)?\.progress$/.test(path) || path.startsWith("progress_after_break")) return "progress";
  const top = path.split(".")[0]!;
  if (top === "goals_addressed") return "goal_areas";
  return top in NOTE_SECTIONS ? (top as NoteSectionId) : null;
}

/** What to call a field in messages: the section's own title once the organization has changed it. */
export function noteFieldLabel(form: NoteForm, path: string): string {
  const section = sectionOfField(path.replace(/\[(\d+)\]/g, ".$1"));
  if (!section || section === "goal_areas" || form.sections[section].title === SECTION_LABELS[section].title) return fieldLabel(path);
  return form.sections[section].title;
}
