import Link from "next/link";
import { CheckCircle2, Download, ExternalLink, History, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { getOrg } from "@/lib/org";
import { formatDateTime } from "@/lib/utils";
import { AmendButton } from "./amend-button";

export async function SignedNoteCard({
  s,
  canAmend,
  amendment,
  supersedes,
  shareSlot,
}: {
  s: {
    id: string;
    version: number;
    signedAt: Date;
    signedName: string | null;
    certificationNumber: string | null;
    title: string | null;
    pdfSha256: string | null;
    supersededAt: Date | null;
  };
  canAmend: boolean;
  amendment: { id: string; status: string; version: number } | null;
  supersedes: { id: string; version: number } | null;
  shareSlot?: React.ReactNode;
}) {
  const { timeZone } = await getOrg();
  return (
    <div className="flex flex-col gap-3">
      {s.supersededAt && amendment && (
        <Alert variant="warning">
          <History />
          <span>
            Superseded on {formatDateTime(s.supersededAt, timeZone)} by{" "}
            <Link className="font-medium underline" href={`/sessions/${amendment.id}`}>
              version {amendment.version}
            </Link>
            . This version is kept on file and can&apos;t be changed.
          </span>
        </Alert>
      )}
      <section className="rounded-xl border border-signed/40 bg-signed-bg/50 p-4">
        <div className="flex flex-col gap-1">
          <p className="flex items-center gap-2 font-semibold text-signed-fg">
            <CheckCircle2 className="size-5" /> Signed {s.version > 1 ? `amendment (v${s.version})` : "note"}
          </p>
          <p className="text-sm">
            Signed by <span className="font-medium">{s.signedName}</span>
            {s.certificationNumber || s.title ? ` (${[s.certificationNumber, s.title].filter(Boolean).join(" / ")})` : ""} on{" "}
            {formatDateTime(s.signedAt, timeZone)}
          </p>
          {supersedes && (
            <p className="text-sm text-muted-foreground">
              Amends{" "}
              <Link className="underline" href={`/sessions/${supersedes.id}`}>
                version {supersedes.version}
              </Link>
            </p>
          )}
          {s.pdfSha256 && (
            <p className="flex items-center gap-1 break-all font-mono text-[11px] text-muted-foreground" title="SHA-256 of the signed PDF">
              <ShieldCheck className="size-3.5 shrink-0" /> SHA-256 {s.pdfSha256}
            </p>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button asChild>
            <a href={`/api/sessions/${s.id}/pdf`} target="_blank" rel="noopener">
              <ExternalLink /> Open PDF
            </a>
          </Button>
          <Button variant="outline" asChild>
            <a href={`/api/sessions/${s.id}/pdf?download=1`}>
              <Download /> Download
            </a>
          </Button>
          {shareSlot}
          {canAmend && <AmendButton sessionId={s.id} resume={!!amendment && amendment.status === "DRAFT"} />}
        </div>
      </section>
    </div>
  );
}
