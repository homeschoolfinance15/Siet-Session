import "server-only";
import type { Child, ChildGoal, Session } from "@prisma/client";
import type { SessionNote } from "@/lib/schema/sessionNote";
import { durationMinutes, mandateLabel, toISODate } from "@/lib/utils";
import { redactChildIdentifiers } from "./redact";
import type { ParseContext } from "./prompts";

type ChildIds = Pick<Child, "firstName" | "lastName" | "nycId" | "dob">;

export function childRedactionInfo(child: ChildIds) {
  return { firstName: child.firstName, lastName: child.lastName, nycId: child.nycId, dobISO: toISODate(child.dob) };
}

/**
 * Builds the AI context. Deliberately excludes the child's name, NYC ID and DOB — goal texts
 * are redacted too, since IEP goals are often written with the child's name in them.
 */
export function buildParseContext(
  s: Pick<Session, "sessionDate" | "startTime" | "endTime">,
  child: ChildIds & Pick<Child, "mandateFrequency" | "mandateMinutes">,
  goals: Pick<ChildGoal, "id" | "area" | "text" | "active">[],
): ParseContext {
  const ids = childRedactionInfo(child);
  return {
    sessionDate: toISODate(s.sessionDate),
    startTime: s.startTime,
    endTime: s.endTime,
    durationMinutes: durationMinutes(s.startTime, s.endTime),
    mandate: mandateLabel(child.mandateFrequency, child.mandateMinutes) || null,
    goals: goals.filter((g) => g.active).map((g) => ({ id: g.id, area: g.area, text: redactChildIdentifiers(g.text, ids) })),
  };
}

/** Goals the AI linked to the child's IEP goals get the original (unredacted) goal wording back. */
export function restoreGoalTexts(note: SessionNote, goals: Pick<ChildGoal, "id" | "text">[]): SessionNote {
  const byId = new Map(goals.map((g) => [g.id, g.text]));
  const restore = <G extends { child_goal_id: string | null; goal_text: string }>(g: G): G =>
    g.child_goal_id && byId.has(g.child_goal_id) ? { ...g, goal_text: byId.get(g.child_goal_id)! } : g;
  return {
    ...note,
    goals_addressed: note.goals_addressed.map(restore),
    collaboration_log: note.collaboration_log.map((e) => ({ ...e, goals: e.goals.map(restore) })),
  };
}
