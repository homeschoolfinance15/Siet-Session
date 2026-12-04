"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroyAllSessionsForUser } from "@/lib/auth/session";
import { enforceRateLimit, RateLimitError } from "@/lib/rateLimit";
import { formToObject, passwordSchema, type FormState } from "@/lib/validation/auth";

const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(120),
  phone: z.string().trim().max(40).transform((v) => v || null),
  certificationNumber: z.string().trim().max(60).transform((v) => v || null),
  title: z.string().trim().max(80).transform((v) => v || null),
});

export async function updateProfileAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireApproved();
  const values = formToObject(fd, ["name", "phone", "certificationNumber", "title"]);
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  await db.user.update({ where: { id: user.id }, data: parsed.data });
  await audit({
    actorId: user.id,
    action: "user.profile_update",
    targetType: "User",
    targetId: user.id,
    metadata: { fields: Object.keys(parsed.data).filter((k) => (parsed.data as Record<string, unknown>)[k] !== (user as Record<string, unknown>)[k]) },
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Profile saved", values };
}

const passwordChangeSchema = z
  .object({ current: z.string().min(1, "Enter your current password").max(200), password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, { message: "Passwords don't match", path: ["confirm"] });

export async function changePasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireApproved();
  try {
    await enforceRateLimit(`pwchange:${user.id}`, 10, 3600);
  } catch (e) {
    if (e instanceof RateLimitError) return { error: e.message };
    throw e;
  }
  const parsed = passwordChangeSchema.safeParse(formToObject(fd, ["current", "password", "confirm"]));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(parsed.data.current, row.passwordHash))) {
    return { fieldErrors: { current: ["Current password is incorrect"] } };
  }
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(parsed.data.password) } });
  // Sign out every other device, keep this one signed in.
  await destroyAllSessionsForUser(user.id);
  await createSession(user.id);
  await audit({ actorId: user.id, action: "auth.password_changed", targetType: "User", targetId: user.id });
  return { ok: true, message: "Password changed. Other devices were signed out." };
}
