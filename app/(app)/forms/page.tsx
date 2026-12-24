import type { OrgFormAudience } from "@prisma/client";
import { Download, Eye, FileText } from "lucide-react";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth/dal";
import { FORM_AUDIENCES } from "@/lib/org-forms";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Forms" };

/** The organization's blank forms, uploaded by an admin in Settings. */
export default async function FormsPage() {
  await requireApproved();
  const forms = await db.orgDocument.findMany({ where: { kind: "FORM", storageKey: { not: null } }, orderBy: { name: "asc" } });
  const groups = (Object.keys(FORM_AUDIENCES) as OrgFormAudience[]).map((a) => ({ audience: a, forms: forms.filter((f) => f.audience === a) })).filter((g) => g.forms.length > 0);
  return (
    <>
      <PageHeader title="Forms" description="Blank forms and policies to open, print or download." />
      {groups.length === 0 && (
        <EmptyState icon={<FileText className="size-6" />} title="No forms yet">
          Your admin hasn&apos;t added any forms.
        </EmptyState>
      )}
      <div className="flex flex-col gap-6">
        {groups.map((g) => (
          <section key={g.audience} className="flex flex-col gap-2">
            <h2 className="font-semibold">{FORM_AUDIENCES[g.audience]}</h2>
            <ul className="flex flex-col gap-2">
              {g.forms.map((f) => (
                <li key={f.id} className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{f.name}</p>
                    {f.description && <p className="text-sm text-muted-foreground">{f.description}</p>}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {(f.mimeType === "application/pdf" || f.mimeType?.startsWith("image/")) && (
                      <Button size="sm" variant="outline" asChild>
                        <a href={`/api/files/org-documents/${f.id}`} target="_blank" rel="noopener">
                          <Eye /> Open
                        </a>
                      </Button>
                    )}
                    <Button size="sm" variant="outline" asChild>
                      <a href={`/api/files/org-documents/${f.id}?download=1`}>
                        <Download /> Download
                      </a>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
