import { OrgLogo } from "@/components/layout/org-logo";
import { getOrg } from "@/lib/org";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const org = await getOrg();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-start px-4 py-8 sm:justify-center">
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <OrgLogo />
        <p className="text-sm font-medium text-muted-foreground">{org.appName}</p>
      </div>
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}
