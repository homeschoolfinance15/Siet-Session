import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateUS, mandateLabel } from "@/lib/utils";

export function ChildCard({
  child,
}: {
  child: {
    id: string;
    firstName: string;
    lastName: string;
    nycId: string;
    site: string | null;
    mandateFrequency: number | null;
    mandateMinutes: number | null;
    lastSessionDate: Date | null;
    draftCount: number;
  };
}) {
  return (
    <Link href={`/children/${child.id}`} className="group block focus-visible:outline-none">
      <Card className="flex items-center gap-3 p-4 transition-colors group-hover:border-primary/40 group-focus-visible:ring-2 group-focus-visible:ring-ring">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-secondary-foreground">
          {child.firstName[0]}
          {child.lastName[0]}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium">
              {child.firstName} {child.lastName}
            </p>
            {child.draftCount > 0 && <Badge variant="draft">{child.draftCount} draft{child.draftCount > 1 ? "s" : ""}</Badge>}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            NYC ID {child.nycId}
            {child.mandateFrequency || child.mandateMinutes ? ` · ${mandateLabel(child.mandateFrequency, child.mandateMinutes)}` : ""}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {child.lastSessionDate ? `Last session ${formatDateUS(child.lastSessionDate)}` : "No sessions yet"}
            {child.site ? ` · ${child.site}` : ""}
          </p>
        </div>
        <ChevronRight className="size-5 text-muted-foreground" />
      </Card>
    </Link>
  );
}
