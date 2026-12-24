import "server-only";
import { ApiError, GoogleGenAI, createPartFromBase64, createPartFromUri } from "@google/genai";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { coerceSessionNote, normalizeSessionNote, sessionNoteSchema, type SessionNote } from "@/lib/schema/sessionNote";
import { isFilled, getIn, noteLeafPaths } from "@/lib/schema/paths";
import { sectionOfField, standardNoteForm, type NoteForm } from "@/lib/schema/note-form";
import { completeAiNote, dropUnknownChoices, sessionNoteResponseSchema } from "./responseSchema";
import { PARSE_SYSTEM_INSTRUCTION, TRANSCRIBE_INSTRUCTION, buildParseUserPrompt, buildRetryPrompt, type ParseContext } from "./prompts";
import { mockParse, mockTranscribe, mockEnabled } from "./mock";

export type AiErrorCode = "NO_KEY" | "INVALID_KEY" | "RATE_LIMIT" | "NETWORK" | "BAD_OUTPUT" | "MODEL" | "TOO_LARGE" | "UNKNOWN";

const MESSAGES: Record<AiErrorCode, string> = {
  NO_KEY: "AI isn't set up yet. Ask your admin to add a Gemini API key. You can still fill in the form yourself.",
  INVALID_KEY: "The Gemini API key was rejected. Ask your admin to check it in Settings. You can still fill in the form yourself.",
  RATE_LIMIT: "The AI is busy or the free quota has been used up for now. Wait a minute and try again, or fill in the form yourself.",
  NETWORK: "Couldn't reach the AI service. Check your connection and try again.",
  BAD_OUTPUT: "The AI couldn't produce a valid form from this description. Try again, add more detail, or fill in the form yourself.",
  MODEL: "The selected Gemini model isn't available. Ask your admin to choose another model in Settings.",
  TOO_LARGE: "The recording is too large to transcribe. Try a shorter recording.",
  UNKNOWN: "Something went wrong with the AI. Try again, or fill in the form yourself.",
};

export class AiError extends Error {
  constructor(
    public code: AiErrorCode,
    message?: string,
    public retryable = code === "RATE_LIMIT" || code === "NETWORK" || code === "UNKNOWN" || code === "BAD_OUTPUT",
  ) {
    super(message ?? MESSAGES[code]);
  }
}

export const DEFAULT_MODEL_FALLBACK = "gemini-flash-latest";

export async function getAiConfig(): Promise<{ apiKey: string; model: string }> {
  const s = await db.appSettings.findUnique({ where: { id: "singleton" }, omit: { logoPng: true } });
  if (mockEnabled()) return { apiKey: "mock", model: s?.geminiModel || "mock-gemini-flash" };
  if (!s?.geminiApiKeyEncrypted) throw new AiError("NO_KEY");
  let apiKey: string;
  try {
    apiKey = decryptSecret(s.geminiApiKeyEncrypted);
  } catch {
    throw new AiError("INVALID_KEY", "The saved Gemini key can't be decrypted (was ENCRYPTION_KEY changed?). Ask your admin to save it again.");
  }
  return { apiKey, model: s.geminiModel || DEFAULT_MODEL_FALLBACK };
}

export function mapAiError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof ApiError) {
    const msg = e.message || "";
    if (e.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) return new AiError("RATE_LIMIT");
    if (e.status === 401 || e.status === 403 || /API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) return new AiError("INVALID_KEY");
    if (e.status === 404 || /not found for API version|is not supported for generateContent/i.test(msg)) return new AiError("MODEL");
    if (e.status === 413) return new AiError("TOO_LARGE");
    if (e.status >= 500) return new AiError("RATE_LIMIT", "The AI service is temporarily unavailable. Please try again in a minute.");
    if (e.status === 400 && /API key/i.test(msg)) return new AiError("INVALID_KEY");
    return new AiError("UNKNOWN");
  }
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|network|socket|AbortError|TimeoutError|aborted/i.test(m)) return new AiError("NETWORK");
  return new AiError("UNKNOWN");
}

function client(apiKey: string) {
  return new GoogleGenAI({ apiKey });
}

// ---------------- Models ----------------

export type ModelInfo = { name: string; displayName: string };

export async function listModels(apiKey: string): Promise<ModelInfo[]> {
  if (mockEnabled()) return [{ name: "mock-gemini-flash", displayName: "Mock Gemini Flash (testing)" }];
  try {
    const pager = await client(apiKey).models.list({ config: { pageSize: 100 } });
    const out: ModelInfo[] = [];
    for await (const m of pager) {
      if (!m.name || !m.supportedActions?.includes("generateContent")) continue;
      const name = m.name.replace(/^models\//, "");
      if (!name.startsWith("gemini")) continue;
      if (/(image|tts|audio|live|embedding|robotics|computer-use|aqa|vision)/i.test(name)) continue;
      out.push({ name, displayName: m.displayName || name });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  } catch (e) {
    throw mapAiError(e);
  }
}

/** Prefer the newest stable "Flash" (not Lite), then flash-latest, then any Flash. */
export function pickDefaultModel(names: string[]): string | null {
  const ver = (n: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] ?? 0);
  const flash = names.filter((n) => /flash/i.test(n) && !/lite/i.test(n));
  const stable = flash.filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort((a, b) => ver(b) - ver(a));
  if (stable[0]) return stable[0];
  if (names.includes("gemini-flash-latest")) return "gemini-flash-latest";
  const any = flash.sort((a, b) => ver(b) - ver(a));
  return any[0] ?? names[0] ?? null;
}

export async function testConnection(apiKey: string, model: string): Promise<{ ok: true; models: ModelInfo[] }> {
  const models = await listModels(apiKey);
  if (!mockEnabled()) {
    try {
      const r = await client(apiKey).models.generateContent({
        model,
        contents: "Reply with the single word OK.",
        config: { maxOutputTokens: 20, abortSignal: AbortSignal.timeout(30_000) },
      });
      if (!r.text) throw new AiError("MODEL", "The model replied with an empty response.");
    } catch (e) {
      throw mapAiError(e);
    }
  }
  return { ok: true, models };
}

// ---------------- Parsing ----------------

export type ParseResult = {
  note: SessionNote;
  aiFilled: string[];
  raw: unknown;
  model: string;
  attempts: number;
};

/** Clean up AI output so it only has the child's goals and the organization's choices, and compute highlight paths. */
export function postProcessAiNote(note: SessionNote, goalIds: string[], form: NoteForm = standardNoteForm()): { note: SessionNote; aiFilled: string[] } {
  const n = normalizeSessionNote(dropUnknownChoices(note, form).note);
  n.ai_meta.missing_fields = n.ai_meta.missing_fields.filter((p) => {
    const section = sectionOfField(p.replace(/\[(\d+)\]/g, ".$1"));
    return !section || !form.sections[section].hidden;
  });
  n.goals_addressed = n.goals_addressed
    .map((g) => ({ ...g, child_goal_id: g.child_goal_id && goalIds.includes(g.child_goal_id) ? g.child_goal_id : null }))
    .slice(0, 3);
  if (n.goals_addressed.length === 0) n.goals_addressed = [{ child_goal_id: null, goal_text: "", progress: null }];
  const addressed = new Set(n.goals_addressed.map((g) => g.goal_text.trim()).filter(Boolean));
  for (const e of n.collaboration_log) {
    e.goals = e.goals
      .map((g) => ({ ...g, child_goal_id: g.child_goal_id && goalIds.includes(g.child_goal_id) ? g.child_goal_id : null }))
      .filter((g) => g.child_goal_id || addressed.has(g.goal_text.trim()));
  }
  const aiFilled = noteLeafPaths(n).filter((p) => isFilled(getIn(n, p)));
  return { note: n, aiFilled };
}

export async function parseSessionDescription(ctx: ParseContext, description: string, form: NoteForm): Promise<ParseResult> {
  const { apiKey, model } = await getAiConfig();
  const goalIds = ctx.goals.map((g) => g.id);

  if (mockEnabled()) {
    const raw = mockParse(ctx, description);
    const parsed = sessionNoteSchema.parse(completeAiNote(raw, form));
    return { ...postProcessAiNote(parsed, goalIds, form), raw, model, attempts: 1 };
  }

  const ai = client(apiKey);
  const userPrompt = buildParseUserPrompt(ctx, description, form);
  const contents: { role: "user" | "model"; parts: { text: string }[] }[] = [{ role: "user", parts: [{ text: userPrompt }] }];
  let lastRaw: unknown = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    let text: string | undefined;
    try {
      const r = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: PARSE_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: sessionNoteResponseSchema(form),
          temperature: 0.1,
          abortSignal: AbortSignal.timeout(90_000),
        },
      });
      text = r.text;
    } catch (e) {
      throw mapAiError(e);
    }
    let json: unknown = null;
    let issues = "";
    try {
      json = JSON.parse(text ?? "");
    } catch {
      issues = "The response was not valid JSON.";
    }
    lastRaw = json ?? text ?? null;
    if (json) {
      const v = sessionNoteSchema.safeParse(completeAiNote(json, form));
      const problems = v.success ? dropUnknownChoices(v.data, form).issues : v.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`);
      // A choice that isn't on the form gets one retry, and is then left out.
      if (v.success && (!problems.length || attempt === 2)) return { ...postProcessAiNote(v.data, goalIds, form), raw: json, model, attempts: attempt };
      issues = problems.slice(0, 20).join("\n");
    }
    contents.push({ role: "model", parts: [{ text: text ?? "" }] }, { role: "user", parts: [{ text: buildRetryPrompt(text ?? "", issues) }] });
  }
  const err = new AiError("BAD_OUTPUT");
  (err as AiError & { raw?: unknown }).raw = lastRaw;
  throw err;
}

// ---------------- Transcription ----------------

const INLINE_MAX = 14 * 1024 * 1024; // inline request limit is ~20 MB incl. base64 overhead

export async function transcribeAudio(audio: Buffer, mimeType: string): Promise<{ text: string; model: string }> {
  const { apiKey, model } = await getAiConfig();
  if (mockEnabled()) return { text: mockTranscribe(audio), model };
  const ai = client(apiKey);
  let uploadedName: string | undefined;
  try {
    let part;
    if (audio.length <= INLINE_MAX) {
      part = createPartFromBase64(audio.toString("base64"), mimeType);
    } else {
      // Large recordings go through the Gemini Files API.
      const f = await ai.files.upload({ file: new Blob([new Uint8Array(audio)], { type: mimeType }), config: { mimeType } });
      uploadedName = f.name;
      let file = f;
      for (let i = 0; i < 30 && file.state === "PROCESSING"; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        file = await ai.files.get({ name: f.name! });
      }
      if (file.state === "FAILED" || !file.uri) throw new AiError("UNKNOWN", "The AI couldn't process this recording.");
      part = createPartFromUri(file.uri, file.mimeType ?? mimeType);
    }
    const r = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [part, { text: TRANSCRIBE_INSTRUCTION }] }],
      config: { temperature: 0, abortSignal: AbortSignal.timeout(110_000) },
    });
    const text = (r.text ?? "").trim();
    if (!text) throw new AiError("BAD_OUTPUT", "No speech was found in the recording.");
    return { text, model };
  } catch (e) {
    throw mapAiError(e);
  } finally {
    if (uploadedName) await ai.files.delete({ name: uploadedName }).catch(() => {});
  }
}

export { coerceSessionNote };
