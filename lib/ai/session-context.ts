import "server-only";
import type { Child, ChildGoal, Session } from "@prisma/client";
import { durationMinutes, mandateLabel, toISODate } from "@/lib/utils";
import type { ParseContext } from "./prompts";

/** Builds the AI context. Deliberately excludes the child's name, NYC ID and DOB. */
export function buildParseContext(s: Session, child: Child, goals: ChildGoal[]): ParseContext {
  return {
    sessionDate: toISODate(s.sessionDate),
    startTime: s.startTime,
    endTime: s.endTime,
    durationMinutes: durationMinutes(s.startTime, s.endTime),
    mandate: mandateLabel(child.mandateFrequency, child.mandateMinutes) || null,
    goals: goals.filter((g) => g.active).map((g) => ({ id: g.id, area: g.area, text: g.text })),
  };
}
