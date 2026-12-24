import { requireAdmin } from "@/lib/auth/dal";
import { getOrg } from "@/lib/org";
import { PageHeader } from "@/components/layout/page-header";
import { NoteFormEditor } from "@/components/admin/settings/note-form-editor";

export const metadata = { title: "Session note settings" };

export default async function SessionNoteSettingsPage() {
  await requireAdmin();
  const org = await getOrg();
  return (
    <>
      <PageHeader title="Session note" description="Changes apply to new notes and open drafts. Notes that are already signed stay as they were signed." />
      <NoteFormEditor initial={org.noteForm} staffTerm={org.staffTerm} />
    </>
  );
}
