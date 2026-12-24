import "server-only";
import { z } from "zod";
import type { CurrentUser } from "@/lib/auth/dal";
import { AuthError } from "@/lib/auth/dal";
import { findChildForUser, findSessionForUser, findResponsibilityFormTeacher, canEditSession } from "@/lib/authz";
import { AUDIO_MAX_BYTES, DOCUMENT_CONTENT_TYPES, DOCUMENT_MAX_BYTES, GEMINI_AUDIO_TYPES, SIGNED_FORM_CONTENT_TYPES, storagePaths } from "./types";

export const uploadPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("org-document") }),
  z.object({ kind: z.literal("document"), childId: z.string().min(1) }),
  z.object({ kind: z.literal("responsibility-form"), userId: z.string().min(1) }),
  z.object({ kind: z.literal("audio"), sessionId: z.string().min(1) }),
]);
export type UploadPayload = z.infer<typeof uploadPayloadSchema>;

/**
 * Decides whether `user` may upload to `pathname`. Throws AuthError otherwise.
 * Shared by the Vercel Blob token route and the local dev upload route.
 */
export async function authorizeUpload(user: CurrentUser, pathname: string, rawPayload: unknown) {
  const parsed = uploadPayloadSchema.safeParse(
    typeof rawPayload === "string" ? (() => { try { return JSON.parse(rawPayload); } catch { return null; } })() : rawPayload,
  );
  if (!parsed.success) throw new AuthError(403, "Invalid upload request");
  if (pathname.includes("..") || pathname.startsWith("/")) throw new AuthError(403, "Invalid path");
  const payload = parsed.data;

  if (payload.kind === "org-document") {
    if (user.role !== "ADMIN") throw new AuthError(404, "Not found");
    if (!pathname.startsWith(storagePaths.orgDocumentPrefix)) throw new AuthError(403, "Path not allowed");
    return { allowedContentTypes: DOCUMENT_CONTENT_TYPES, maximumSizeInBytes: DOCUMENT_MAX_BYTES };
  }

  if (payload.kind === "document") {
    const child = await findChildForUser(user, payload.childId);
    if (!child) throw new AuthError(404, "Not found");
    if (!pathname.startsWith(storagePaths.documentPrefix(child.id))) throw new AuthError(403, "Path not allowed");
    return { allowedContentTypes: DOCUMENT_CONTENT_TYPES, maximumSizeInBytes: DOCUMENT_MAX_BYTES };
  }

  if (payload.kind === "responsibility-form") {
    const teacher = await findResponsibilityFormTeacher(user, payload.userId);
    if (!teacher) throw new AuthError(404, "Not found");
    if (!pathname.startsWith(storagePaths.responsibilityFormPrefix(teacher.id))) throw new AuthError(403, "Path not allowed");
    return { allowedContentTypes: SIGNED_FORM_CONTENT_TYPES, maximumSizeInBytes: DOCUMENT_MAX_BYTES };
  }

  const session = await findSessionForUser(user, payload.sessionId);
  if (!session || !canEditSession(user, session)) throw new AuthError(404, "Not found");
  if (!pathname.startsWith(storagePaths.audioPrefix(session.childId, session.id))) throw new AuthError(403, "Path not allowed");
  return { allowedContentTypes: GEMINI_AUDIO_TYPES, maximumSizeInBytes: AUDIO_MAX_BYTES };
}
