"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setChildArchivedAction } from "@/lib/actions/children";

export function ArchiveChildButton({ childId, archived }: { childId: string; archived: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (!archived && !confirm("Archive this child? Their notes and documents are kept and can be restored.")) return;
        start(async () => {
          const r = await setChildArchivedAction(childId, !archived);
          if (r.ok) {
            toast.success(archived ? "Child restored" : "Child archived");
            router.push(archived ? `/children/${childId}` : "/children");
          } else toast.error(r.error ?? "Failed");
        });
      }}
    >
      {archived ? <ArchiveRestore /> : <Archive />}
      {archived ? "Restore" : "Archive"}
    </Button>
  );
}
