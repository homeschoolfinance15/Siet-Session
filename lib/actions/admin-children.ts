"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";

/**
 * Move a child to another teacher. Existing sessions stay with the teacher who ran them
 * (signing is personal); new sessions are logged by the new teacher.
 */
export async function reassignChildAction(childId: string, teacherId: string): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireAdmin();
  const [child, teacher] = await Promise.all([
    db.child.findUnique({ where: { id: childId }, include: { teacher: { select: { name: true } } } }),
    db.user.findUnique({ where: { id: teacherId } }),
  ]);
  if (!child) return { ok: false, error: "Child not found." };
  if (!teacher || teacher.status !== "APPROVED") return { ok: false, error: "Choose an approved teacher." };
  if (child.teacherId === teacher.id) return { ok: true };
  await db.child.update({ where: { id: child.id }, data: { teacherId: teacher.id } });
  await audit({
    actorId: admin.id,
    action: "child.reassign",
    targetType: "Child",
    targetId: child.id,
    metadata: { from: child.teacherId, fromName: child.teacher.name, to: teacher.id, toName: teacher.name },
  });
  revalidatePath("/admin/children");
  revalidatePath(`/children/${child.id}`);
  return { ok: true };
}
