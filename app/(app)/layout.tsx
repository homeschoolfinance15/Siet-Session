import { requireApproved } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { AppHeader } from "@/components/layout/app-header";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireApproved();
  const hasForms = (await db.orgDocument.count({ where: { kind: "FORM", storageKey: { not: null } } })) > 0;
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader user={{ name: user.name, role: user.role }} hasForms={hasForms} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-4 sm:px-6 sm:pt-6">{children}</main>
    </div>
  );
}
