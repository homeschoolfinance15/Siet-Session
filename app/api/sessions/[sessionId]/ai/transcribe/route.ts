import { z } from "zod";
import { db } from "@/lib/db";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { apiSession, canEditSession } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rateLimit";
import { AiError, transcribeAudio } from "@/lib/ai/gemini";
import { storage, readAll, storagePaths, AUDIO_MAX_BYTES, GEMINI_AUDIO_TYPES } from "@/lib/storage";

export const maxDuration = 120;

const bodySchema = z.object({ pathname: z.string().min(1).max(500) });

export async function POST(req: Request, ctx: { params: Promise<{ sessionId: string }> }) {
  try {
    const user = await apiRequireApproved();
    const { sessionId } = await ctx.params;
    const s = await apiSession(user, sessionId);
    if (!canEditSession(user, s)) return Response.json({ code: "LOCKED", error: "This note can't be edited." }, { status: 409 });
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ code: "INVALID", error: "Invalid request" }, { status: 400 });
    const { pathname } = parsed.data;
    if (!pathname.startsWith(storagePaths.audioPrefix(s.childId, s.id)) || pathname.includes("..")) {
      return Response.json({ code: "INVALID", error: "Invalid recording" }, { status: 400 });
    }

    const rl = await rateLimit(`ai:transcribe:${user.id}`, 30, 60 * 60);
    if (!rl.ok) {
      return Response.json({ code: "RATE_LIMIT", retryable: true, error: "Too many transcriptions in the last hour. Try again later or type instead." }, { status: 429 });
    }

    const st = storage();
    const obj = await st.get(pathname);
    if (!obj) return Response.json({ code: "INVALID", error: "Recording not found. Please record again." }, { status: 404 });
    const mime = obj.contentType.split(";")[0]!.trim().toLowerCase();
    if (obj.size > AUDIO_MAX_BYTES || !GEMINI_AUDIO_TYPES.includes(mime)) {
      await st.delete(pathname).catch(() => {});
      return Response.json({ code: "INVALID", error: "Unsupported or too-large recording." }, { status: 400 });
    }
    const settings = await db.appSettings.findUnique({ where: { id: "singleton" } });
    await db.session.update({ where: { id: s.id }, data: { audioKey: pathname, audioUploadedAt: new Date() } });

    try {
      const audio = await readAll(obj.stream);
      const { text, model } = await transcribeAudio(audio, mime === "audio/x-wav" ? "audio/wav" : mime);
      // Privacy: delete the audio after a successful transcription unless the admin chose to keep it.
      if (!settings?.keepAudio) {
        await st.delete(pathname).catch((e) => console.error("[audio] delete failed", e));
        await db.session.update({ where: { id: s.id }, data: { audioKey: null, audioUploadedAt: null } });
      }
      await audit({
        actorId: user.id,
        action: "session.ai_transcribe",
        targetType: "Session",
        targetId: s.id,
        metadata: { ok: true, model, bytes: obj.size, audioKept: !!settings?.keepAudio },
      });
      return Response.json({ ok: true, text });
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError("UNKNOWN");
      if (err.code === "UNKNOWN") console.error("[ai.transcribe]", e);
      await audit({ actorId: user.id, action: "session.ai_transcribe", targetType: "Session", targetId: s.id, metadata: { ok: false, code: err.code } });
      return Response.json({ ok: false, code: err.code, retryable: err.retryable, error: err.message }, { status: err.code === "RATE_LIMIT" ? 429 : 502 });
    }
  } catch (e) {
    return authErrorResponse(e);
  }
}
