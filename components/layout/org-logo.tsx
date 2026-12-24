import { getOrg, orgLogoUrl } from "@/lib/org";
import { cn } from "@/lib/utils";

/** The organization's logo from Settings, or its name when there is no logo. */
export async function OrgLogo({ className }: { className?: string }) {
  const org = await getOrg();
  const src = orgLogoUrl(org);
  if (!src) return org.name ? <p className="text-xl font-semibold text-primary">{org.name}</p> : null;
  // eslint-disable-next-line @next/next/no-img-element -- served from the database, already small
  return <img src={src} alt={org.name || org.appName} className={cn("h-20 w-auto max-w-56 object-contain", className)} />;
}
