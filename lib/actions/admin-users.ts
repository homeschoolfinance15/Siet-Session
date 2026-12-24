"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireAdmin } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { destroyAllSessionsForUser } from "@/lib/auth/session";
import { sendMail } from "@/lib/mailer";
import { getAppUrl } from "@/lib/request";

const opSchema = z.object({
  userId: z.string().min(1),
  op: z.enum(["approve", "reject", "disable", "enable", "promote", "demote"]),
});

export type AdminUserResult = { ok: boolean; error?: string };

export async function adminUserAction(input: { userId: string; op: string }): Promise<AdminUserResult> {
  const admin = await requireAdmin();
  const parsed = opSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };
  const { userId, op } = parsed.data;
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { ok: false, error: "User not found" };
  if (target.id === admin.id && (op === "disable" || op === "demote" || op === "reject")) {
    return { ok: false, error: "You can't do that to your own account." };
  }

  switch (op) {
    case "approve":
      await db.user.update({
        where: { id: userId },
        data: { status: "APPROVED", approvedAt: new Date(), approvedById: admin.id },
      });
      await audit({ actorId: admin.id, action: "user.approve", targetType: "User", targetId: userId });
      await sendMail({
        to: target.email,
        subject: `Your ${(await getOrg()).appName} account is approved`,
        text: `Hi ${target.name},\n\nYour account has been approved. You can sign in here:\n${getAppUrl()}/login`,
      });
      break;
    case "reject":
      await db.user.update({ where: { id: userId }, data: { status: "REJECTED" } });
      await destroyAllSessionsForUser(userId);
      await audit({ actorId: admin.id, action: "user.reject", targetType: "User", targetId: userId });
      break;
    case "disable":
      if (target.role === "ADMIN") {
        const admins = await db.user.count({ where: { role: "ADMIN", status: "APPROVED" } });
        if (admins <= 1) return { ok: false, error: "You can't disable the last admin." };
      }
      await db.user.update({ where: { id: userId }, data: { status: "DISABLED" } });
      await destroyAllSessionsForUser(userId);
      await audit({ actorId: admin.id, action: "user.disable", targetType: "User", targetId: userId });
      break;
    case "enable":
      await db.user.update({
        where: { id: userId },
        data: { status: "APPROVED", approvedAt: target.approvedAt ?? new Date(), approvedById: target.approvedById ?? admin.id, failedLoginCount: 0, lockedUntil: null },
      });
      await audit({ actorId: admin.id, action: "user.enable", targetType: "User", targetId: userId });
      break;
    case "promote":
      if (target.status !== "APPROVED") return { ok: false, error: "Approve the account first." };
      await db.user.update({ where: { id: userId }, data: { role: "ADMIN" } });
      await audit({ actorId: admin.id, action: "user.promote_admin", targetType: "User", targetId: userId });
      break;
    case "demote": {
      const admins = await db.user.count({ where: { role: "ADMIN", status: "APPROVED" } });
      if (admins <= 1) return { ok: false, error: "You can't remove the last admin." };
      await db.user.update({ where: { id: userId }, data: { role: "TEACHER" } });
      await audit({ actorId: admin.id, action: "user.demote_admin", targetType: "User", targetId: userId });
      break;
    }
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
