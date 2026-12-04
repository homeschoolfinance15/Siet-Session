import Image from "next/image";
import { Download, ExternalLink, FileText, LinkIcon } from "lucide-react";
import { db } from "@/lib/db";
import { findShareLink, shareLinkState } from "@/lib/share/links";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatDateUS } from "@/lib/utils";

export const metadata = { title: "Shared SEIT session note", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function SharedNotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await findShareLink(token);
  const ok = link && shareLinkState(link) === "active" && link.session.status === "SIGNED" && link.session.pdfKey && !link.session.archivedAt;
  const settings = ok ? await db.appSettings.findUnique({ where: { id: "singleton" }, select: { orgName: true } }) : null;

  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-10">
      <Image src="/logo.png" alt="Almond Tree New York" width={120} height={75} priority />
      <div className="mt-6 w-full max-w-md rounded-xl border bg-card p-6 text-center shadow-sm">
        {ok ? (
          <>
            <FileText className="mx-auto size-10 text-primary" />
            <h1 className="mt-3 text-xl font-semibold">SEIT session note</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {settings?.orgName ?? "Almond Tree NY Inc."} · Session date {formatDateUS(link.session.sessionDate)}
              {link.session.version > 1 ? ` · Amended (v${link.session.version})` : ""}
            </p>
            {link.session.supersededAt && (
              <p className="mt-3 rounded-md bg-draft-bg p-2 text-sm text-draft-fg">This note has since been amended. Ask the sender for the newest version.</p>
            )}
            <div className="mt-5 flex flex-col gap-2">
              <Button asChild size="lg">
                <a href={`/s/${token}/pdf`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> Open PDF
                </a>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href={`/s/${token}/pdf?download=1`} rel="noreferrer">
                  <Download /> Download PDF
                </a>
              </Button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">This private link expires {formatDateTime(link.expiresAt)}. Please don&apos;t forward it.</p>
          </>
        ) : (
          <>
            <LinkIcon className="mx-auto size-10 text-muted-foreground" />
            <h1 className="mt-3 text-xl font-semibold">Link not available</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This share link has expired or was turned off. Ask the person who sent it for a new link.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
