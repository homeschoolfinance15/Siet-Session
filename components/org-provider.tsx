"use client";
import { createContext, useContext } from "react";
import { DEFAULT_TERMS, type OrgTerms } from "@/lib/org-defaults";

const OrgContext = createContext<OrgTerms>(DEFAULT_TERMS);

/** Makes the organization's own terms and time zone available to browser components. */
export function OrgProvider({ terms, children }: { terms: OrgTerms; children: React.ReactNode }) {
  return <OrgContext value={terms}>{children}</OrgContext>;
}

export const useOrg = () => useContext(OrgContext);
