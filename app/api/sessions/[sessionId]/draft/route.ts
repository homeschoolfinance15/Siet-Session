import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { apiSession, canEditSession } from "@/lib/authz";
import { sessionNoteSchema } from "@/lib/schema/sessionNote";

const bodySchema = z.object({
  formData: sessionNoteSchema,
  aiFilledFields: z.array(z.string().max(200)).max(200),
});

/**
 * Autosave for drafts. A route handler (not a server action) so the client can
 * flush with `fetch(..., { keepalive: true })` when the tab is hidden or closed.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ sessionId: string }> }) {
  try {
    const user = await apiRequireApproved();
    const { sessionId } = await ctx.params;
    const s = await apiSession(user, sessionId);
    if (!canEditSession(user, s)) {
      return Response.json({ error: "This note is signed or read-only and can't be changed." }, { status: 409 });
    }
    const json = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return Response.json({ error: "Invalid form data", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
    }
    // Conditional update guards against a sign/lock racing with an autosave.
    const r = await db.session.updateMany({
      where: { id: s.id, status: "DRAFT", supersededAt: null, archivedAt: null },
      data: {
        formData: parsed.data.formData as Prisma.InputJsonValue,
        aiFilledFields: parsed.data.aiFilledFields,
      },
    });
    if (r.count === 0) return Response.json({ error: "This note is locked." }, { status: 409 });
    const updated = await db.session.findUnique({ where: { id: s.id }, select: { updatedAt: true } });
    return Response.json({ ok: true, updatedAt: updated?.updatedAt.toISOString() });
  } catch (e) {
    return authErrorResponse(e);
  }
}
