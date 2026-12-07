"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DeleteDialog } from "@/components/common/delete-dialog";
import { deleteChildAction } from "@/lib/actions/delete";

export function DeleteChildButton({
  childId,
  childName,
  counts,
  backHref,
}: {
  childId: string;
  childName: string;
  counts: { sessions: number; signed: number; documents: number };
  backHref: string;
}) {
  const router = useRouter();
  return (
    <DeleteDialog
      label="Delete child"
      title={`Delete ${childName}?`}
      description={
        <>
          <p>
            This permanently deletes {childName} and everything attached: {counts.sessions} session note{counts.sessions === 1 ? "" : "s"}
            {counts.signed ? ` (${counts.signed} signed)` : ""}, {counts.documents} document{counts.documents === 1 ? "" : "s"}, all IEP goals and
            share links. It can&apos;t be undone.
          </p>
          <p>If the child just left your caseload, archive them instead (Edit → Archive).</p>
        </>
      }
      confirmText={childName}
      onConfirm={async (typed) => {
        const r = await deleteChildAction(childId, typed);
        if (!r.ok) return r.error;
        toast.success(`${childName} deleted`);
        router.push(backHref);
        router.refresh();
      }}
    />
  );
}
