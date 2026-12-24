"use server";

import { revalidatePath } from "next/cache";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { encryptSecret } from "@/lib/crypto";
import { isReadableBrandColor, TIME_ZONES } from "@/lib/org-defaults";
import { decodePng } from "@/lib/signature";
import { AiError, getAiConfig, listModels, pickDefaultModel, testConnection, type ModelInfo } from "@/lib/ai/gemini";

const LOGO_MAX_BYTES = 1024 * 1024;

type Result = { ok: boolean; error?: string; message?: string };

export async function saveGeminiKeyAction(apiKey: string): Promise<Result & { models?: ModelInfo[]; model?: string | null }> {
  const admin = await requireAdmin();
  const key = String(apiKey ?? "").trim();
  if (key.length < 20 || key.length > 200 || /\s/.test(key)) return { ok: false, error: "That doesn't look like a Gemini API key." };
  // Validate the key by listing models before saving it.
  let models: ModelInfo[] = [];
  try {
    models = await listModels(key);
  } catch (e) {
    return { ok: false, error: e instanceof AiError ? e.message : "Couldn't verify the key." };
  }
  const current = await db.appSettings.findUnique({ where: { id: "singleton" } });
  const model =
    current?.geminiModel && models.some((m) => m.name === current.geminiModel)
      ? current.geminiModel
      : pickDefaultModel(models.map((m) => m.name));
  await db.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", geminiApiKeyEncrypted: encryptSecret(key), geminiApiKeyLast4: key.slice(-4), geminiModel: model },
    update: { geminiApiKeyEncrypted: encryptSecret(key), geminiApiKeyLast4: key.slice(-4), geminiModel: model },
  });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "geminiApiKey", last4: key.slice(-4), model } });
  revalidatePath("/admin/settings", "layout");
  return { ok: true, message: "API key saved and verified.", models, model };
}

export async function clearGeminiKeyAction(): Promise<Result> {
  const admin = await requireAdmin();
  await db.appSettings.update({ where: { id: "singleton" }, data: { geminiApiKeyEncrypted: null, geminiApiKeyLast4: null } });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "geminiApiKey", cleared: true } });
  revalidatePath("/admin/settings", "layout");
  return { ok: true };
}

export async function loadModelsAction(): Promise<Result & { models?: ModelInfo[] }> {
  await requireAdmin();
  try {
    const { apiKey } = await getAiConfig();
    return { ok: true, models: await listModels(apiKey) };
  } catch (e) {
    return { ok: false, error: e instanceof AiError ? e.message : "Couldn't load models." };
  }
}

export async function saveModelAction(model: string): Promise<Result> {
  const admin = await requireAdmin();
  const m = z.string().trim().min(3).max(100).regex(/^[a-z0-9.\-_]+$/i).safeParse(model);
  if (!m.success) return { ok: false, error: "Invalid model name" };
  await db.appSettings.update({ where: { id: "singleton" }, data: { geminiModel: m.data } });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "geminiModel", model: m.data } });
  revalidatePath("/admin/settings", "layout");
  return { ok: true, message: "Model saved." };
}

export async function testConnectionAction(): Promise<Result> {
  await requireAdmin();
  try {
    const { apiKey, model } = await getAiConfig();
    await testConnection(apiKey, model);
    return { ok: true, message: `Connected. ${model} answered.` };
  } catch (e) {
    return { ok: false, error: e instanceof AiError ? e.message : "Connection failed." };
  }
}

const orgSchema = z.object({
  orgName: z.string().trim().min(2, "Enter the organization's name.").max(120),
  orgAddress: z.string().trim().max(200),
  appName: z.string().trim().min(2, "Enter a name for the app.").max(40),
  mailFromName: z
    .string()
    .trim()
    .max(80)
    .transform((s) => s || null),
  childIdLabel: z.string().trim().min(2, "Enter what the child's ID number is called.").max(24),
  staffTerm: z.string().trim().min(2, "Enter what you call your teachers.").max(24),
  timeZone: z.enum(TIME_ZONES.map((t) => t.value), { message: "Choose a time zone." }),
});

export async function saveOrgAction(input: z.input<typeof orgSchema>): Promise<Result> {
  const admin = await requireAdmin();
  const p = orgSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the organization details." };
  await db.appSettings.update({ where: { id: "singleton" }, data: p.data });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "org", ...p.data } });
  revalidatePath("/", "layout");
  return { ok: true, message: "Organization details saved." };
}

/** null goes back to the standard color. */
export async function saveBrandColorAction(color: string | null): Promise<Result> {
  const admin = await requireAdmin();
  if (color !== null) {
    if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return { ok: false, error: "Choose a color." };
    if (!isReadableBrandColor(color)) return { ok: false, error: "That color is too light to read white text on. Choose a darker one." };
  }
  await db.appSettings.update({ where: { id: "singleton" }, data: { brandColor: color?.toLowerCase() ?? null } });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "brandColor", color } });
  revalidatePath("/", "layout");
  return { ok: true, message: "Color saved." };
}

/** The browser sends the logo already scaled down, as a PNG. null removes it. */
export async function saveLogoAction(dataUrl: string | null): Promise<Result> {
  const admin = await requireAdmin();
  let png: Uint8Array<ArrayBuffer> | null = null;
  if (dataUrl !== null) {
    const decoded = decodePng(dataUrl, { maxBytes: LOGO_MAX_BYTES, maxWidth: 2000, maxHeight: 2000 });
    if (!decoded) return { ok: false, error: "That picture couldn't be used. Try a PNG or JPG." };
    png = new Uint8Array(decoded);
    try {
      // It's printed on every note, so make sure the PDF generator accepts it.
      await (await PDFDocument.create()).embedPng(png);
    } catch {
      return { ok: false, error: "That picture couldn't be used. Try a PNG or JPG." };
    }
  }
  await db.appSettings.update({ where: { id: "singleton" }, data: { logoPng: png, logoUpdatedAt: png ? new Date() : null } });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "logo", removed: !png } });
  revalidatePath("/", "layout");
  return { ok: true, message: png ? "Logo saved." : "Logo removed." };
}

export async function savePreschoolCodeAction(code: string): Promise<Result> {
  const admin = await requireAdmin();
  const p = z.string().trim().max(30).safeParse(code);
  if (!p.success) return { ok: false, error: "Keep the code under 30 characters." };
  await db.appSettings.update({ where: { id: "singleton" }, data: { preschoolCode: p.data || null } });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "preschoolCode", preschoolCode: p.data } });
  revalidatePath("/admin/settings", "layout");
  return { ok: true, message: "Code saved." };
}

const audioSchema = z.object({ keepAudio: z.boolean(), audioRetentionDays: z.number().int().min(1).max(365) });

export async function saveAudioSettingsAction(input: { keepAudio: boolean; audioRetentionDays: number }): Promise<Result> {
  const admin = await requireAdmin();
  const p = audioSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Retention must be 1–365 days." };
  await db.appSettings.update({ where: { id: "singleton" }, data: p.data });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "audio", ...p.data } });
  revalidatePath("/admin/settings", "layout");
  return { ok: true, message: "Audio settings saved." };
}
