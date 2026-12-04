"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword, DUMMY_HASH } from "@/lib/auth/password";
import { createSession, destroyAllSessionsForUser, destroyCurrentSession } from "@/lib/auth/session";
import { getCurrentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rateLimit";
import { getAppUrl, getClientIp } from "@/lib/request";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { sendMail } from "@/lib/mailer";
import { ensureBootstrap } from "@/lib/bootstrap";
import {
  emailSchema,
  formToObject,
  loginSchema,
  resetSchema,
  signupSchema,
  type FormState,
} from "@/lib/validation/auth";

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;

export async function signupAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formToObject(fd, ["name", "email", "phone", "certificationNumber", "title"]);
  const parsed = signupSchema.safeParse({ ...values, password: fd.get("password") });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  }
  const ip = await getClientIp();
  const rl = await rateLimit(`signup:ip:${ip ?? "unknown"}`, 10, 60 * 60);
  if (!rl.ok) return { error: "Too many sign-up attempts. Please try again later.", values };

  const { name, email, password, phone, certificationNumber, title } = parsed.data;
  const exists = await db.user.findUnique({ where: { email } });
  if (exists) {
    return { fieldErrors: { email: ["An account with this email already exists. Try signing in."] }, values };
  }
  const user = await db.user.create({
    data: {
      name,
      email,
      phone,
      certificationNumber,
      title,
      passwordHash: await hashPassword(password),
      role: "TEACHER",
      status: "PENDING",
    },
  });
  await audit({ actorId: user.id, action: "auth.signup", targetType: "User", targetId: user.id, ip });

  // Notify admins
  const admins = await db.user.findMany({ where: { role: "ADMIN", status: "APPROVED" }, select: { email: true } });
  if (admins.length) {
    await sendMail({
      to: admins.map((a) => a.email),
      subject: "New SEIT teacher waiting for approval",
      text: `${name} (${email}) signed up and is waiting for approval.\n\nReview: ${getAppUrl()}/admin/teachers?status=PENDING`,
    });
  }

  await createSession(user.id);
  redirect("/pending");
}

export async function loginAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await ensureBootstrap();
  const values = formToObject(fd, ["email"]);
  const parsed = loginSchema.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const { email, password } = parsed.data;
  const ip = await getClientIp();

  const [ipRl, emailRl] = await Promise.all([
    rateLimit(`login:ip:${ip ?? "unknown"}`, 30, 15 * 60),
    rateLimit(`login:email:${email}`, 15, 15 * 60),
  ]);
  if (!ipRl.ok || !emailRl.ok) {
    return { error: "Too many sign-in attempts. Please wait a few minutes and try again.", values };
  }

  const user = await db.user.findUnique({ where: { email } });
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    return { error: `Too many failed attempts. This account is locked for ${mins} more minute(s).`, values };
  }

  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    if (user) {
      const failed = user.failedLoginCount + 1;
      await db.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: failed >= MAX_FAILED_LOGINS ? 0 : failed,
          lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCKOUT_MINUTES * 60000) : null,
        },
      });
      await audit({
        actorId: user.id,
        action: "auth.login_failed",
        targetType: "User",
        targetId: user.id,
        metadata: { locked: failed >= MAX_FAILED_LOGINS },
        ip,
      });
    } else {
      await audit({ actorId: null, action: "auth.login_failed", targetType: "User", metadata: { email }, ip });
    }
    return { error: "Email or password is incorrect.", values };
  }

  if (user.status === "DISABLED") {
    return { error: "This account has been disabled. Please contact your administrator.", values };
  }
  if (user.status === "REJECTED") {
    return { error: "This account request was not approved. Please contact your administrator.", values };
  }

  await db.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
  await createSession(user.id);
  await audit({ actorId: user.id, action: "auth.login", targetType: "User", targetId: user.id, ip });

  const next = fd.get("next");
  if (user.status === "PENDING") redirect("/pending");
  if (typeof next === "string" && next.startsWith("/") && !next.startsWith("//")) redirect(next);
  redirect(user.role === "ADMIN" ? "/admin" : "/dashboard");
}

export async function logoutAction() {
  const u = await getCurrentUser();
  await destroyCurrentSession();
  if (u) await audit({ actorId: u.id, action: "auth.logout", targetType: "User", targetId: u.id });
  redirect("/login");
}

export async function forgotPasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(fd.get("email"));
  if (!parsed.success) return { fieldErrors: { email: ["Enter a valid email address"] } };
  const email = parsed.data;
  const ip = await getClientIp();
  const rl = await rateLimit(`reset:ip:${ip ?? "unknown"}`, 10, 60 * 60);
  const rl2 = await rateLimit(`reset:email:${email}`, 3, 60 * 60);
  const generic: FormState = {
    ok: true,
    message: "If an account exists for that email, we've sent a link to reset the password. It expires in 1 hour.",
  };
  if (!rl.ok || !rl2.ok) return generic;

  const user = await db.user.findUnique({ where: { email } });
  if (user && user.status !== "DISABLED" && user.status !== "REJECTED") {
    const token = randomToken(32);
    await db.passwordResetToken.create({
      data: { userId: user.id, tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
    });
    const link = `${getAppUrl()}/reset-password?token=${encodeURIComponent(token)}`;
    await sendMail({
      to: user.email,
      subject: "Reset your SEIT Notes password",
      text: `Hi ${user.name},\n\nUse this link to reset your password (valid for 1 hour):\n${link}\n\nIf you didn't ask for this, you can ignore this email.`,
    });
    await audit({ actorId: user.id, action: "auth.password_reset_requested", targetType: "User", targetId: user.id, ip });
  }
  return generic;
}

export async function resetPasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const parsed = resetSchema.safeParse({
    token: fd.get("token"),
    password: fd.get("password"),
    confirm: fd.get("confirm"),
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const rec = await db.passwordResetToken.findUnique({ where: { tokenHash: sha256Hex(parsed.data.token) } });
  if (!rec || rec.usedAt || rec.expiresAt < new Date()) {
    return { error: "This reset link is invalid or has expired. Please request a new one." };
  }
  await db.$transaction([
    db.user.update({
      where: { id: rec.userId },
      data: { passwordHash: await hashPassword(parsed.data.password), failedLoginCount: 0, lockedUntil: null },
    }),
    db.passwordResetToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
  ]);
  await destroyAllSessionsForUser(rec.userId);
  await audit({ actorId: rec.userId, action: "auth.password_reset", targetType: "User", targetId: rec.userId });
  return { ok: true, message: "Your password has been reset. You can sign in now." };
}
