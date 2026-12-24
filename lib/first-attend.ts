import "server-only";
import { db } from "@/lib/db";

/**
 * First attend form status for a child. Session notes can't be started until the form is submitted.
 * Children who already have sessions (from before the form existed) aren't blocked, only reminded.
 */
export async function firstAttendStatus(childId: string) {
  const [form, first, sessionCount] = await Promise.all([
    db.firstAttendForm.findUnique({ where: { childId }, include: { submittedBy: { select: { name: true } } } }),
    db.session.findFirst({ where: { childId, archivedAt: null }, orderBy: { sessionDate: "asc" }, select: { sessionDate: true } }),
    db.session.count({ where: { childId } }),
  ]);
  return { form, earliestSession: first?.sessionDate ?? null, required: !form && sessionCount === 0 };
}

export async function needsFirstAttendForm(childId: string): Promise<boolean> {
  return (await firstAttendStatus(childId)).required;
}
