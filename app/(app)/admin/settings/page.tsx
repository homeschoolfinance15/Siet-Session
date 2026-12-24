import { requireAdmin } from "@/lib/auth/dal";
import { getOrg, orgLogoUrl } from "@/lib/org";
import { PageHeader } from "@/components/layout/page-header";
import { BrandColorSettings, LogoSettings, OrgSettings } from "@/components/admin/settings/organization-forms";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireAdmin();
  const org = await getOrg();
  return (
    <>
      <PageHeader title="Organization" description="Changes apply to new notes and forms. Notes that are already signed keep the PDF they were signed with." />
      <div className="flex flex-col gap-4">
        <OrgSettings
          initial={{
            orgName: org.name,
            orgAddress: org.address,
            appName: org.appName,
            mailFromName: org.mailFromName ?? "",
            childIdLabel: org.childIdLabel,
            staffTerm: org.staffTerm,
            timeZone: org.timeZone,
          }}
        />
        <LogoSettings src={orgLogoUrl(org)} />
        <BrandColorSettings color={org.brandColor} />
      </div>
    </>
  );
}
