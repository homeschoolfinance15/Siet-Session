"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DeleteDialog } from "@/components/common/delete-dialog";
import { deleteSessionAction } from "@/lib/actions/delete";

export function DeleteSessionButton({ sessionId, childId, signed }: { sessionId: string; childId: string; signed: boolean }) {
  const router = useRouter();
  return (
    <DeleteDialog
      label={signed ? "Delete note" : "Delete draft"}
      title={signed ? "Delete this signed note?" : "Delete this draft?"}
      description={
        signed ? (
          <>
            <p>
              This permanently deletes the signed note, its PDF, signature and share links. It can&apos;t be undone, and the note will no longer be
              available for billing or audits.
            </p>
            <p>To correct a note, use an amendment instead. The deletion is recorded in the audit log.</p>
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
        router.push(`/children/${childId}`);
        router.refresh();
      }}
    />
  );
}
