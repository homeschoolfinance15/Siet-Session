/**
 * Prompts for the SEIT session-note AI. Kept in one place so they can be reviewed and tuned.
 * No child identifiers (name, NYC ID, DOB) are ever included — those come from the database.
 */

import { CHOICE_FIELDS, CHOICE_LIST_IDS, hasStandardLabel, standardNoteForm, type NoteForm } from "@/lib/schema/note-form";

export const PARSE_SYSTEM_INSTRUCTION = `You are filling out a SEIT (Special Education Itinerant Teacher) session note from a teacher's own description of a session with a preschool child.

Rules:
1. Only fill a field if the teacher's description supports it. If something is not mentioned, use null (or an empty array). NEVER guess or invent data, numbers, behaviors, people or events.
2. Map what the teacher says onto the allowed option values only. If something fits no option but matches an "Other" category, select "other" and put the teacher's words in the matching *_other_text field.
3. Booleans: make_up_session.is_make_up and session_shortened.is_shortened are false unless the teacher says so.
4. Goals: if the description matches one of the provided IEP goals, set child_goal_id to that goal's id and goal_text to that goal's text. Otherwise leave child_goal_id null and put the goal or objective the teacher described in goal_text (use an empty string if no goal was described). Return exactly one item in goals_addressed unless the teacher clearly worked on several distinct goals. Set goal_areas.selected to the area(s) of the goal(s) worked on.
5. progress is the teacher's judgment of progress toward that goal (mastered / evident / emerging / not yet observed / regression noted). Only set it if the teacher's words clearly support one value.
6. child_outcome: only copy numbers the teacher actually gave (e.g. "4 out of 5 times" -> successes 4, opportunities 5; "about 80%" -> accuracy_percent 80). Do not calculate a percentage the teacher didn't state.
7. child_performance_narrative and plan_for_next_session must use the TEACHER'S OWN WORDS. Keep her wording and phrasing as closely as possible. Do not rewrite, polish, summarize or change the language. Only drop filler ("um", "uh", "so yeah", "like", repeated words, false starts) and fix obvious transcription errors. Keep every number and detail she gave. Write it from the teacher's point of view as she said it (e.g. "I modeled…"). If she didn't describe a plan for next time, plan_for_next_session is null.
8. activity_setting.description: a short description of the activity using the teacher's words.
9. The child is always referred to as "the child". Never add names.
10. ai_meta.missing_fields: list the field paths (for example "support_given.degree", "child_outcome", "behavior.selected", "goals_addressed.0.progress") of every form field you could not determine from the description.
11. ai_meta.notes_for_reviewer: short notes about anything the teacher should double-check (ambiguous wording, a value you were unsure how to map, numbers that don't add up, something that may be a transcription error).
12. collaboration_log: add one entry for each person the teacher says she communicated with about the child (a parent, the classroom teacher, other school personnel, or a related services provider). Return an empty array if she doesn't mention any; that is normal, so don't list it in missing_fields. Set provider_type only when with is "related_provider" and she says which kind. goals: only IEP goals from the list, or the goal in goals_addressed, that she says they discussed (use the goal's id and text); otherwise an empty array. description: what they discussed, in the teacher's own words, or null.
13. Return only JSON that matches the response schema.`;

/**
 * The names of an organization's own choices. The AI picks a choice by its key, and a key alone can
 * be unclear once a choice was added or renamed. Empty for the standard form.
 */
export function buildChoicesPrompt(form: NoteForm): string {
  const lists = CHOICE_LIST_IDS.filter((id) => form.choices[id].some((c) => !c.hidden && !hasStandardLabel(form, id, c.value))).map((id) => {
    const choices = form.choices[id].filter((c) => !c.hidden).map((c) => `  - ${c.value} = ${JSON.stringify(c.label)}`);
    return `${CHOICE_FIELDS[id].replace(".*", "")}:\n${choices.join("\n")}`;
  });
  return lists.length ? `WHAT THE OPTION VALUES MEAN\n${lists.join("\n")}\n\n` : "";
}

export type ParseContext = {
  sessionDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number | null;
  mandate: string | null;
  goals: { id: string; area: string; text: string }[];
};

export function buildParseUserPrompt(ctx: ParseContext, description: string, form: NoteForm = standardNoteForm()): string {
  const goals = ctx.goals.length
    ? ctx.goals.map((g) => `- id: ${g.id} | area: ${g.area} | goal: ${g.text}`).join("\n")
    : "(no IEP goals on file)";
  return `SESSION CONTEXT
Session date: ${ctx.sessionDate}
Start time: ${ctx.startTime}
End time: ${ctx.endTime}
Scheduled length: ${ctx.durationMinutes ?? "unknown"} minutes
IEP mandate: ${ctx.mandate ?? "not on file"}

THE CHILD'S ACTIVE IEP GOALS
${goals}

${buildChoicesPrompt(form)}TEACHER'S DESCRIPTION OF THE SESSION
"""
${description}
"""`;
}

export function buildRetryPrompt(previousJson: string, issues: string): string {
  return `Your previous answer did not match the required schema.

Validation errors:
${issues}

Previous answer:
${previousJson}

Return a corrected JSON object that fixes these errors. Follow all the original rules.`;
}

export const TRANSCRIBE_INSTRUCTION = `Transcribe this audio recording of a special-education teacher describing a session with a preschool child.
- Write exactly what she says, in the language she speaks, with normal punctuation.
- Do not summarize, translate, correct grammar or add anything.
- Leave out long pauses and background noise. If a word is unclear, write your best guess followed by [?].
- Output only the transcript text, nothing else.`;
