import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { mockEnabled } from "@/lib/ai/mock";
import { PageHeader } from "@/components/layout/page-header";
import { AudioSettings, GeminiSettings, OrgSettings } from "@/components/admin/settings-forms";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireAdmin();
  const s = await db.appSettings.upsert({ where: { id: "singleton" }, create: { id: "singleton" }, update: {} });
  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-4">
        <GeminiSettings last4={s.geminiApiKeyLast4} model={s.geminiModel} mock={mockEnabled()} />
        <OrgSettings orgName={s.orgName} orgAddress={s.orgAddress} />
        <AudioSettings keepAudio={s.keepAudio} retentionDays={s.audioRetentionDays} />
      </div>
    </>
  );
}
