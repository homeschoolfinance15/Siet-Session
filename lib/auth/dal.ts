import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Role, UserStatus } from "@prisma/client";
import { readSessionCookie, validateSessionToken } from "./session";
import { ensureBootstrap } from "@/lib/bootstrap";

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  certificationNumber: string | null;
  title: string | null;
  phone: string | null;
  defaultSignatureKey: string | null;
};

/** Per-request memoized lookup of the signed-in user (Data Access Layer). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  await ensureBootstrap();
  const token = await readSessionCookie();
  if (!token) return null;
  const s = await validateSessionToken(token);
  if (!s) return null;
  const u = s.user;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    certificationNumber: u.certificationNumber,
    title: u.title,
    phone: u.phone,
    defaultSignatureKey: u.defaultSignatureKey,
  };
});

/** Any signed-in user (pending included). */
export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

/** Signed-in AND approved (teacher or admin). Pending users go to /pending. */
export async function requireApproved(): Promise<CurrentUser> {
  const u = await requireUser();
  if (u.status !== "APPROVED") redirect("/pending");
  return u;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const u = await requireApproved();
  if (u.role !== "ADMIN") redirect("/dashboard");
  return u;
}

export class AuthError extends Error {
  constructor(
    public status: 401 | 403 | 404,
    message: string,
  ) {
    super(message);
  }
}

/** For route handlers / server actions that must not redirect: throws AuthError. */
export async function apiRequireApproved(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) throw new AuthError(401, "Not signed in");
  if (u.status !== "APPROVED") throw new AuthError(403, "Account not approved");
  return u;
}

export async function apiRequireAdmin(): Promise<CurrentUser> {
  const u = await apiRequireApproved();
  if (u.role !== "ADMIN") throw new AuthError(403, "Admins only");
  return u;
}

export function authErrorResponse(e: unknown): Response {
  if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "Something went wrong" }, { status: 500 });
}
