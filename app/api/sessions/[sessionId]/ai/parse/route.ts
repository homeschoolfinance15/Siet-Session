import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { apiSession, canEditSession } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rateLimit";
import { AiError, parseSessionDescription } from "@/lib/ai/gemini";
import { buildParseContext } from "@/lib/ai/session-context";
import { redactChildIdentifiers } from "@/lib/ai/redact";
import { toISODate } from "@/lib/utils";

export const maxDuration = 120;

const bodySchema = z.object({ text: z.string().trim().min(10, "Describe the session in a few sentences first.").max(20000) });

export async function POST(req: Request, ctx: { params: Promise<{ sessionId: string }> }) {
  try {
    const user = await apiRequireApproved();
    const { sessionId } = await ctx.params;
    const s = await apiSession(user, sessionId);
    if (!canEditSession(user, s)) return Response.json({ code: "LOCKED", error: "This note can't be edited." }, { status: 409 });
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ code: "INVALID", error: parsed.error.issues[0]?.message }, { status: 400 });

    const rl = await rateLimit(`ai:parse:${user.id}`, 30, 60 * 60);
    if (!rl.ok) {
      return Response.json(
        { code: "RATE_LIMIT", retryable: true, error: `You've used the AI a lot in the last hour. Try again in ${Math.ceil(rl.retryAfterSec / 60)} min, or fill in the form yourself.` },
        { status: 429 },
      );
    }

    const child = await db.child.findUniqueOrThrow({ where: { id: s.childId }, include: { goals: true } });
    const text = parsed.data.text;
    const redacted = redactChildIdentifiers(text, {
      firstName: child.firstName,
      lastName: child.lastName,
      nycId: child.nycId,
      dobISO: toISODate(child.dob),
    });

    // Save the (unredacted) description first so it is never lost, even if the AI fails.
    await db.session.update({ where: { id: s.id }, data: { transcript: text } });

    try {
      const result = await parseSessionDescription(buildParseContext(s, child, child.goals), redacted);
      await db.session.update({
        where: { id: s.id },
        data: {
          aiRawResponse: result.raw as Prisma.InputJsonValue,
          aiModel: result.model,
          aiParsedAt: new Date(),
        },
      });
      await audit({
        actorId: user.id,
        action: "session.ai_parse",
        targetType: "Session",
        targetId: s.id,
        metadata: { model: result.model, attempts: result.attempts, ok: true, chars: text.length },
      });
      return Response.json({ ok: true, note: result.note, aiFilled: result.aiFilled, model: result.model });
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError("UNKNOWN");
      const raw = (e as { raw?: unknown }).raw;
      if (raw !== undefined) {
        await db.session.update({ where: { id: s.id }, data: { aiRawResponse: raw as Prisma.InputJsonValue } }).catch(() => {});
      }
      await audit({
        actorId: user.id,
        action: "session.ai_parse",
        targetType: "Session",
        targetId: s.id,
        metadata: { ok: false, code: err.code },
      });
      if (err.code === "UNKNOWN") console.error("[ai.parse]", e);
      return Response.json(
        { ok: false, code: err.code, retryable: err.retryable, error: err.message },
        { status: err.code === "RATE_LIMIT" ? 429 : err.code === "NO_KEY" ? 503 : 502 },
      );
    }
  } catch (e) {
    return authErrorResponse(e);
  }
}
