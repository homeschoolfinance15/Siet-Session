import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { mockEnabled } from "@/lib/ai/mock";
import { PageHeader } from "@/components/layout/page-header";
import { AudioSettings, GeminiSettings } from "@/components/admin/settings-forms";

export const metadata = { title: "AI and recordings" };

export default async function AiSettingsPage() {
  await requireAdmin();
  const s = await db.appSettings.findUniqueOrThrow({
    where: { id: "singleton" },
    select: { geminiApiKeyLast4: true, geminiModel: true, keepAudio: true, audioRetentionDays: true },
  });
  return (
    <>
      <PageHeader title="AI and recordings" />
      <div className="flex flex-col gap-4">
        <GeminiSettings last4={s.geminiApiKeyLast4} model={s.geminiModel} mock={mockEnabled()} />
        <AudioSettings keepAudio={s.keepAudio} retentionDays={s.audioRetentionDays} />
      </div>
    </>
  );
}
