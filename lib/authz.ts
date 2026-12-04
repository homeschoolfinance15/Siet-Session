import "server-only";
import type { Prisma } from "@prisma/client";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth/dal";
import { AuthError } from "@/lib/auth/dal";

/**
 * Every record access goes through these helpers. Teachers only reach rows they own;
 * admins reach everything. Missing and forbidden look identical (404) so IDs can't be probed.
 */

export function childScope(user: CurrentUser): Prisma.ChildWhereInput {
  return user.role === "ADMIN" ? {} : { teacherId: user.id };
}

export function sessionScope(user: CurrentUser): Prisma.SessionWhereInput {
  return user.role === "ADMIN" ? {} : { teacherId: user.id };
}

export function documentScope(user: CurrentUser): Prisma.ChildDocumentWhereInput {
  return user.role === "ADMIN" ? {} : { child: { teacherId: user.id } };
}

export async function findChildForUser(user: CurrentUser, childId: string) {
  if (!childId || typeof childId !== "string") return null;
  return db.child.findFirst({ where: { id: childId, ...childScope(user) } });
}

export async function findSessionForUser(user: CurrentUser, sessionId: string) {
  if (!sessionId || typeof sessionId !== "string") return null;
  return db.session.findFirst({ where: { id: sessionId, ...sessionScope(user) } });
}

export async function findDocumentForUser(user: CurrentUser, documentId: string) {
  if (!documentId || typeof documentId !== "string") return null;
  return db.childDocument.findFirst({ where: { id: documentId, ...documentScope(user) } });
}

/** Page helpers: 404 when not accessible. */
export async function getChildOr404(user: CurrentUser, childId: string) {
  const c = await findChildForUser(user, childId);
  if (!c) notFound();
  return c;
}

/** API helpers: throw AuthError(404). */
export async function apiChild(user: CurrentUser, childId: string) {
  const c = await findChildForUser(user, childId);
  if (!c) throw new AuthError(404, "Not found");
  return c;
}
export async function apiSession(user: CurrentUser, sessionId: string) {
  const s = await findSessionForUser(user, sessionId);
  if (!s) throw new AuthError(404, "Not found");
  return s;
}
export async function apiDocument(user: CurrentUser, documentId: string) {
  const d = await findDocumentForUser(user, documentId);
  if (!d) throw new AuthError(404, "Not found");
  return d;
}

/** Only the session's own teacher may edit or sign it (signing is a personal certification). */
export function canEditSession(user: CurrentUser, s: { teacherId: string; status: string; supersededAt: Date | null; archivedAt: Date | null }) {
  return s.teacherId === user.id && s.status === "DRAFT" && !s.supersededAt && !s.archivedAt;
}
