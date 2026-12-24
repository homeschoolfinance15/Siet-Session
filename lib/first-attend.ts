import "server-only";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";

/**
 * First attend form status for a child. By default session notes can't be started until the form is submitted;
 * the organization can turn that into a reminder, or not use the form (Settings → Forms).
 * Children who already have sessions (from before the form existed) aren't blocked, only reminded.
 */
export async function firstAttendStatus(childId: string) {
  const [{ firstAttendRule: rule }, form, first, sessionCount] = await Promise.all([
    getOrg(),
    db.firstAttendForm.findUnique({ where: { childId }, include: { submittedBy: { select: { name: true } } } }),
    db.session.findFirst({ where: { childId, archivedAt: null }, orderBy: { sessionDate: "asc" }, select: { sessionDate: true } }),
    db.session.count({ where: { childId } }),
  ]);
  return { used: rule !== "OFF", form, earliestSession: first?.sessionDate ?? null, required: rule === "REQUIRED" && !form && sessionCount === 0 };
}

export async function needsFirstAttendForm(childId: string): Promise<boolean> {
  return (await firstAttendStatus(childId)).required;
}
