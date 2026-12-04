"use client";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminUserAction } from "@/lib/actions/admin-users";

type Op = "approve" | "reject" | "disable" | "enable" | "promote" | "demote";

const LABEL: Record<Op, string> = {
  approve: "Approve",
  reject: "Reject",
  disable: "Disable",
  enable: "Re-enable",
  promote: "Make admin",
  demote: "Remove admin",
};
const CONFIRM: Partial<Record<Op, string>> = {
  reject: "Reject this account request?",
  disable: "Disable this account? They will be signed out and blocked from signing in. Their data is kept.",
  promote: "Give this user full admin access to all children and notes?",
  demote: "Remove admin access from this user?",
};

export function UserActions({
  userId,
  status,
  role,
  isSelf,
}: {
  userId: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "DISABLED";
  role: "ADMIN" | "TEACHER";
  isSelf: boolean;
}) {
  const [pending, start] = useTransition();
  const ops: Op[] = [];
  if (status === "PENDING") ops.push("approve", "reject");
  if (status === "APPROVED" && !isSelf) ops.push("disable");
  if (status === "DISABLED" || status === "REJECTED") ops.push("enable");
  if (status === "APPROVED" && role === "TEACHER") ops.push("promote");
  if (role === "ADMIN" && !isSelf) ops.push("demote");

  const run = (op: Op) => {
    if (CONFIRM[op] && !confirm(CONFIRM[op])) return;
    start(async () => {
      const r = await adminUserAction({ userId, op });
      if (r.ok) toast.success(`${LABEL[op]}: done`);
      else toast.error(r.error ?? "Failed");
    });
  };

  return (
    <div className="flex flex-wrap gap-2">
      {ops.map((op) => (
        <Button
          key={op}
          size="sm"
          disabled={pending}
          variant={op === "approve" || op === "enable" ? "default" : op === "reject" || op === "disable" ? "outline" : "secondary"}
          onClick={() => run(op)}
        >
          {LABEL[op]}
        </Button>
      ))}
    </div>
  );
}
