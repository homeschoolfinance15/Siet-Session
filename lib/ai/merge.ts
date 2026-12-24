import type { SessionNote } from "@/lib/schema/sessionNote";
import { getIn, isFilled, noteLeafPaths, setIn } from "@/lib/schema/paths";

export type MergeConflict = { path: string; current: unknown; incoming: unknown };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Merges a fresh AI result into the current draft.
 * - Empty fields and fields still marked as AI-filled are replaced.
 * - Teacher-owned values (filled and not AI-highlighted) are never overwritten silently:
 *   multi-selects get the new options added; anything else (including the collaboration log, whose
 *   entries can't be matched up reliably) is returned as a conflict to ask about.
 */
export function mergeAiResult(
  current: SessionNote,
  currentAi: string[],
  incoming: SessionNote,
): { note: SessionNote; aiFilled: string[]; conflicts: MergeConflict[] } {
  let note: SessionNote = structuredClone(current);
  const ai = new Set(currentAi);
  const conflicts: MergeConflict[] = [];

  // Make room for extra goals the AI found.
  while (note.goals_addressed.length < incoming.goals_addressed.length) {
    note.goals_addressed.push({ child_goal_id: null, goal_text: "", progress: null });
  }

  for (const path of noteLeafPaths(incoming)) {
    const inc = getIn(incoming, path);
    if (!isFilled(inc)) continue;
    const cur = getIn(note, path);
    const teacherOwned = isFilled(cur) && !ai.has(path);
    const goalText = /^goals_addressed\.(\d+)\.goal_text$/.exec(path);

    if (!teacherOwned) {
      note = setIn(note, path, inc);
      if (goalText) note = setIn(note, `goals_addressed.${goalText[1]}.child_goal_id`, getIn(incoming, `goals_addressed.${goalText[1]}.child_goal_id`) ?? null);
      ai.add(path);
    } else if (same(cur, inc)) {
      continue;
    } else if (Array.isArray(cur) && Array.isArray(inc) && path !== "collaboration_log") {
      const union = [...cur, ...inc.filter((x) => !cur.includes(x))];
      if (union.length !== cur.length) {
        note = setIn(note, path, union);
        ai.add(path);
      }
    } else {
      conflicts.push({ path, current: cur, incoming: inc });
    }
  }
  note.ai_meta = incoming.ai_meta;
  return { note, aiFilled: [...ai], conflicts };
}

/** Applies the conflicts the teacher chose to replace. */
export function applyConflicts(
  note: SessionNote,
  aiFilled: string[],
  incoming: SessionNote,
  accepted: MergeConflict[],
): { note: SessionNote; aiFilled: string[] } {
  let n = note;
  const ai = new Set(aiFilled);
  for (const c of accepted) {
    n = setIn(n, c.path, c.incoming);
    const g = /^goals_addressed\.(\d+)\.goal_text$/.exec(c.path);
    if (g) n = setIn(n, `goals_addressed.${g[1]}.child_goal_id`, getIn(incoming, `goals_addressed.${g[1]}.child_goal_id`) ?? null);
    ai.add(c.path);
  }
  return { note: n, aiFilled: [...ai] };
}
