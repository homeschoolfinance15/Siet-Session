import { Badge } from "@/components/ui/badge";

export function UserStatusBadge({ status }: { status: string }) {
  const v =
    status === "APPROVED" ? "signed" : status === "PENDING" ? "draft" : status === "DISABLED" ? "muted" : "destructive";
  return <Badge variant={v as "signed" | "draft" | "muted" | "destructive"}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>;
}

export function SessionStatusBadge({ status, superseded }: { status: string; superseded?: boolean }) {
  if (superseded) return <Badge variant="muted">Superseded</Badge>;
  return status === "SIGNED" ? <Badge variant="signed">Signed</Badge> : <Badge variant="draft">Draft</Badge>;
}
