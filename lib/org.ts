import "server-only";
import { cache } from "react";
import type { FirstAttendRule } from "@prisma/client";
import { db } from "@/lib/db";
import { DEFAULT_TERMS, type OrgTerms } from "@/lib/org-defaults";

export type Org = OrgTerms & {
  name: string;
  address: string;
  /** "#rrggbb", or null for the standard color */
  brandColor: string | null;
  /** Changes whenever the logo does; null when there is no logo. */
  logoVersion: string | null;
  mailFromName: string | null;
  preschoolCode: string | null;
  firstAttendRule: FirstAttendRule;
  firstAttendName: string;
  invoiceTemplateId: string | null;
};

const EMPTY: Org = { ...DEFAULT_TERMS, name: "", address: "", brandColor: null, logoVersion: null, mailFromName: null, preschoolCode: null, firstAttendRule: "REQUIRED", firstAttendName: "First attend form", invoiceTemplateId: null };

/** The organization's settings (without the logo image), read once per request. */
export const getOrg = cache(async (): Promise<Org> => {
  const s = await db.appSettings.findUnique({ where: { id: "singleton" }, omit: { logoPng: true, geminiApiKeyEncrypted: true } });
  if (!s) return EMPTY;
  return {
    name: s.orgName,
    address: s.orgAddress,
    appName: s.appName,
    brandColor: s.brandColor,
    logoVersion: s.logoUpdatedAt ? s.logoUpdatedAt.getTime().toString(36) : null,
    mailFromName: s.mailFromName,
    childIdLabel: s.childIdLabel,
    staffTerm: s.staffTerm,
    timeZone: s.timeZone,
    preschoolCode: s.preschoolCode,
    firstAttendRule: s.firstAttendRule,
    firstAttendName: s.firstAttendName,
    invoiceTemplateId: s.invoiceTemplateId,
  };
});

export async function getOrgLogo(): Promise<Uint8Array | null> {
  const s = await db.appSettings.findUnique({ where: { id: "singleton" }, select: { logoPng: true } });
  return s?.logoPng ?? null;
}

export const orgLogoUrl = (org: Org) => (org.logoVersion ? `/branding/logo?v=${org.logoVersion}` : null);
