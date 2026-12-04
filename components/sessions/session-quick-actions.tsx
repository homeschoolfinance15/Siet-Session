import Link from "next/link";
import { Download, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SessionQuickActions({
  session,
}: {
  session: { id: string; status: "DRAFT" | "SIGNED"; hasPdf: boolean; superseded: boolean };
}) {
  if (session.status === "DRAFT")
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={`/sessions/${session.id}`}>Continue</Link>
      </Button>
    );
  if (!session.hasPdf) return null;
  return (
    <div className="flex gap-1">
      <Button size="icon" variant="ghost" asChild>
        <a href={`/api/sessions/${session.id}/pdf`} target="_blank" rel="noopener" aria-label="View PDF">
          <Eye />
        </a>
      </Button>
      <Button size="icon" variant="ghost" asChild>
        <a href={`/api/sessions/${session.id}/pdf?download=1`} aria-label="Download PDF">
          <Download />
        </a>
      </Button>
    </div>
  );
}
