"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { encryptSecret } from "@/lib/crypto";
import { AiError, getAiConfig, listModels, pickDefaultModel, testConnection, type ModelInfo } from "@/lib/ai/gemini";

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
  revalidatePath("/admin/settings");
  return { ok: true, message: "API key saved and verified.", models, model };
}

export async function clearGeminiKeyAction(): Promise<Result> {
  const admin = await requireAdmin();
  await db.appSettings.update({ where: { id: "singleton" }, data: { geminiApiKeyEncrypted: null, geminiApiKeyLast4: null } });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "geminiApiKey", cleared: true } });
  revalidatePath("/admin/settings");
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
  revalidatePath("/admin/settings");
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
  orgName: z.string().trim().min(2).max(120),
  orgAddress: z.string().trim().min(2).max(200),
});

export async function saveOrgAction(input: { orgName: string; orgAddress: string }): Promise<Result> {
  const admin = await requireAdmin();
  const p = orgSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Enter the organization name and address." };
  await db.appSettings.update({ where: { id: "singleton" }, data: p.data });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "org", ...p.data } });
  revalidatePath("/admin/settings");
  return { ok: true, message: "Organization info saved." };
}

const audioSchema = z.object({ keepAudio: z.boolean(), audioRetentionDays: z.number().int().min(1).max(365) });

export async function saveAudioSettingsAction(input: { keepAudio: boolean; audioRetentionDays: number }): Promise<Result> {
  const admin = await requireAdmin();
  const p = audioSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Retention must be 1–365 days." };
  await db.appSettings.update({ where: { id: "singleton" }, data: p.data });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "audio", ...p.data } });
  revalidatePath("/admin/settings");
  return { ok: true, message: "Audio settings saved." };
}
