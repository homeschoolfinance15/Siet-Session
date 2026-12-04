import type { Child } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth/dal";
import { EmptyState } from "@/components/layout/page-header";

// Replaced in Phase 3.
export async function SessionsTab({ child }: { user: CurrentUser; child: Child }) {
  return <EmptyState title="No sessions yet">{child.firstName}&apos;s sessions will appear here.</EmptyState>;
}
