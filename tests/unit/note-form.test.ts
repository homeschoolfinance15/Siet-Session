import { describe, expect, it } from "vitest";
import { buildChoicesPrompt } from "@/lib/ai/prompts";
import { completeAiNote, dropUnknownChoices, sessionNoteResponseSchema } from "@/lib/ai/responseSchema";
import { generateNarrative } from "@/lib/narrative";
import { sampleNote } from "@/lib/pdf/sample";
import { noteFieldLabel, packNoteForm, resolveNoteForm, shownChoices, showsSection, standardNoteForm, type NoteForm } from "@/lib/schema/note-form";
import { emptySessionNote, type SessionNote } from "@/lib/schema/sessionNote";
import { validateForSigning } from "@/lib/validation/signing";

const header = { startTime: "09:00", endTime: "10:00", mandateMinutes: 60 };
const change = (fn: (f: NoteForm) => void) => {
  const f = standardNoteForm();
  fn(f);
  return f;
};

describe("the organization's session note form", () => {
  it("stores only what differs from the standard form, and reads it back the same", () => {
    expect(packNoteForm(standardNoteForm(), "SEIT")).toEqual({});
    const form = change((f) => {
      f.title = "Visit Note";
      f.sections.behavior.hidden = true;
      f.choices.strategies.splice(2, 0, { value: "custom_songs_a1", label: "Songs", hidden: false });
      f.choices.strategies[0]!.label = "Showing how";
      f.rules.plan = "REQUIRED";
    });
    const stored = JSON.parse(JSON.stringify(packNoteForm(form, "SEIT")));
    expect(Object.keys(stored).sort()).toEqual(["choices", "rules", "sections", "title"]);
    expect(resolveNoteForm(stored)).toEqual(form);
  });

  it("follows the teacher title, and never hides the goal", () => {
    expect(resolveNoteForm(null, "SLP").choices.progress_after_break.map((c) => c.label)).toContain("SLP absence");
    expect(resolveNoteForm({ sections: { goal_areas: { hidden: true } } }).sections.goal_areas.hidden).toBe(false);
  });

  it("falls back to the standard form when the stored one can't be read", () => {
    expect(resolveNoteForm({ choices: "nope" })).toEqual(standardNoteForm());
  });

  it("keeps showing hidden sections and choices that a note already uses", () => {
    const form = change((f) => {
      f.sections.support_given.hidden = true;
      f.choices.strategies.find((c) => c.value === "modeling")!.hidden = true;
    });
    expect(showsSection(form, "support_given", sampleNote())).toBe(true);
    expect(showsSection(form, "support_given", emptySessionNote())).toBe(false);
    expect(shownChoices(form, "strategies", ["modeling"]).map((c) => c.value)).toContain("modeling");
    expect(shownChoices(form, "strategies").map((c) => c.value)).not.toContain("modeling");
    expect(shownChoices(form, "strategies").at(-1)!.value).toBe("other");
  });

  it("uses the organization's section names in messages", () => {
    const form = change((f) => (f.sections.support_given.title = "Help given"));
    expect(noteFieldLabel(form, "support_given.degree")).toBe("Help given");
    expect(noteFieldLabel(form, "behavior.selected")).toBe("Behavior");
  });
});

describe("the organization's signing rules", () => {
  it("can require, remind about or ignore a field", () => {
    const n = sampleNote();
    n.plan_for_next_session = null;
    n.support_given.degree = null;
    const form = change((f) => {
      f.rules.plan = "REQUIRED";
      f.rules.support_degree = "OFF";
    });
    expect(validateForSigning(n, header).errors).toEqual({});
    const r = validateForSigning(n, header, form);
    expect(Object.keys(r.errors)).toEqual(["plan_for_next_session"]);
    expect(r.warnings).toEqual([]);
    form.rules.plan = "REMINDER";
    expect(validateForSigning(n, header, form)).toMatchObject({ errors: {}, warnings: [{ path: "plan_for_next_session" }] });
  });

  it("skips rules for hidden sections, and always checks times and types", () => {
    const n = sampleNote();
    n.child_performance_narrative = null;
    n.session_type = null;
    const form = change((f) => (f.sections.child_performance_narrative.hidden = true));
    expect(Object.keys(validateForSigning(n, header).errors)).toEqual(["session_type", "child_performance_narrative"]);
    expect(Object.keys(validateForSigning(n, header, form).errors)).toEqual(["session_type"]);
  });

  it("can block signing when the session is shorter than the mandate", () => {
    const form = change((f) => (f.rules.session_length = "REQUIRED"));
    expect(validateForSigning(sampleNote(), { ...header, endTime: "09:30" }, form).errors).toHaveProperty(["session_shortened.is_shortened"]);
  });
});

describe("the AI and an organization's own form", () => {
  const form = change((f) => {
    f.choices.strategies = [{ value: "custom_songs_a1", label: "Songs", hidden: false }, ...f.choices.strategies.map((c) => ({ ...c, hidden: c.value === "modeling" }))];
    f.sections.behavior.hidden = true;
    f.sections.progress.hidden = true;
  });

  it("offers the organization's choices and leaves hidden sections out", () => {
    const s = sessionNoteResponseSchema(form);
    const strategies = s.properties!.strategies_used!.properties!.selected!.items!.enum!;
    expect(strategies).toContain("custom_songs_a1");
    expect(strategies).not.toContain("modeling");
    expect(s.properties!.behavior).toBeUndefined();
    expect(s.required).not.toContain("behavior");
    expect(s.properties!.goals_addressed!.items!.properties!.progress).toBeUndefined();
    // One organization's form must not leak into the next request.
    expect(sessionNoteResponseSchema().properties!.behavior).toBeDefined();
  });

  it("explains renamed and added choices, and says nothing about the standard form", () => {
    expect(buildChoicesPrompt(standardNoteForm())).toBe("");
    expect(buildChoicesPrompt(form)).toContain('custom_songs_a1 = "Songs"');
    expect(buildChoicesPrompt(form)).not.toContain("goal_areas");
  });

  it("removes choices that aren't on the form and fills in hidden sections as empty", () => {
    const partial: Partial<SessionNote> = sampleNote();
    delete partial.behavior;
    const note = completeAiNote(partial, form) as SessionNote;
    expect(note.behavior.selected).toEqual([]);
    expect(note.goals_addressed[0]!.progress).toBeNull();
    const r = dropUnknownChoices(note, form);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toContain('strategies_used.selected: "modeling"');
    expect(r.note.strategies_used.selected).not.toContain("modeling");
    expect(dropUnknownChoices(sampleNote(), standardNoteForm()).issues).toEqual([]);
  });
});

describe("the narrative and an organization's own choices", () => {
  it("uses its wording, and doesn't force it into sentences written for the standard choices", () => {
    const form = change((f) => {
      f.choices.strategies[0]!.label = "Showing how";
      f.choices.progress.find((c) => c.value === "emerging")!.label = "Getting there";
      f.choices.engagement.unshift({ value: "custom_calm_a1", label: "Calm", hidden: false });
    });
    const n = sampleNote();
    n.child_response_engagement.selected = ["custom_calm_a1"];
    const text = generateNarrative(n, { childName: "Avi", form });
    expect(text).toContain("used showing how,");
    expect(text).toContain('progress was recorded as "Getting there"');
    expect(text).toContain("Avi had this response: calm");
  });
});
