"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DeleteDialog } from "@/components/common/delete-dialog";
import { deleteSessionAction } from "@/lib/actions/delete";

export function DeleteSessionButton({
  sessionId,
  childId,
  signed,
  compact = false,
  when,
}: {
  sessionId: string;
  childId: string;
  signed: boolean;
  /** Icon-only button for lists; stays on the current page after deleting. */
  compact?: boolean;
  /** e.g. "12/07/2026", shown in the dialog title. */
  when?: string;
}) {
  const router = useRouter();
  return (
    <DeleteDialog
      iconOnly={compact}
      variant={compact ? "ghost" : "outline"}
      label={signed ? `Delete note${when ? ` from ${when}` : ""}` : `Delete draft${when ? ` from ${when}` : ""}`}
      title={signed ? `Delete this signed note${when ? ` (${when})` : ""}?` : `Delete this draft${when ? ` (${when})` : ""}?`}
      description={
        signed ? (
          <>
            <p>
              This permanently deletes the signed note, its PDF, signature and share links. It can&apos;t be undone, and the note will no longer be
              available for billing or audits.
            </p>
            <p>To correct a mistake but keep the record, use Amend instead. The deletion is recorded in the audit log.</p>
          </>
        ) : (
          <p>This permanently deletes the draft and any recording. It can&apos;t be undone.</p>
        )
      }
      confirmText={signed ? "DELETE" : undefined}
      onConfirm={async (typed) => {
        const r = await deleteSessionAction(sessionId, typed);
        if (!r.ok) return r.error;
        toast.success(signed ? "Note deleted" : "Draft deleted");
        if (!compact) router.push(`/children/${childId}`);
        router.refresh();
      }}
    />
  );
}
