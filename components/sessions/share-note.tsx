"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, Link2, Loader2, Mail, Share2, Smartphone, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { createShareLinkAction, logNativeShareAction, revokeShareLinkAction } from "@/lib/actions/share";
import { useOrg } from "@/components/org-provider";
import { formatDateTime } from "@/lib/utils";

export type ShareLinkRow = {
  id: string;
  state: "active" | "expired" | "revoked";
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  accessCount: number;
  lastAccessAt: string | null;
  createdBy: string;
};

const DAY_OPTIONS = [1, 3, 7, 14, 30];

const noopSubscribe = () => () => {};
/** Whether this device can hand a PDF file to the OS share sheet (most phones can). */
function canShareFiles(): boolean {
  try {
    const probe = new File([new Uint8Array([37])], "probe.pdf", { type: "application/pdf" });
    return typeof navigator.share === "function" && !!navigator.canShare?.({ files: [probe] });
  } catch {
    return false;
  }
}

export function ShareNote({
  sessionId,
  fileName,
  title,
  mailSubject,
  links,
  canCreate,
}: {
  sessionId: string;
  fileName: string;
  title: string;
  /** Kept free of the child's name: email subjects are widely visible. */
  mailSubject: string;
  links: ShareLinkRow[];
  canCreate: boolean;
}) {
  const { staffTerm, timeZone } = useOrg();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [days, setDays] = React.useState("7");
  const [created, setCreated] = React.useState<{ url: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = React.useState<null | "native" | "create" | string>(null);
  const [copied, setCopied] = React.useState(false);
  const nativeFiles = React.useSyncExternalStore(noopSubscribe, canShareFiles, () => false);

  const shareFile = async () => {
    setBusy("native");
    try {
      const res = await fetch(`/api/sessions/${sessionId}/pdf?download=1`);
      if (!res.ok) throw new Error("download");
      const file = new File([await res.blob()], fileName, { type: "application/pdf" });
      if (!navigator.canShare?.({ files: [file] })) throw new Error("unsupported");
      await navigator.share({ files: [file], title });
      void logNativeShareAction(sessionId);
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error("Couldn't open the share sheet. Create a link instead.");
    } finally {
      setBusy(null);
    }
  };

  const createLink = async () => {
    setBusy("create");
    setCopied(false);
    const r = await createShareLinkAction(sessionId, Number(days));
    setBusy(null);
    if (!r.ok) return void toast.error(r.error);
    setCreated({ url: r.url, expiresAt: r.expiresAt });
    router.refresh();
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it manually.");
    }
  };

  const revoke = async (id: string) => {
    setBusy(id);
    const r = await revokeShareLinkAction(id);
    setBusy(null);
    if (!r.ok) return void toast.error(r.error ?? "Couldn't revoke the link");
    toast.success("Link turned off");
    router.refresh();
  };

  const mailto = created
    ? `mailto:?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(
        `Here is the signed ${staffTerm} session note:\n\n${created.url}\n\nThis private link expires ${formatDateTime(created.expiresAt, timeZone)}.`,
      )}`
    : "";

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Share2 /> Share
      </Button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setCreated(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share signed note</DialogTitle>
            <DialogDescription>Send the PDF from your phone, or create a private link that expires.</DialogDescription>
          </DialogHeader>

          {nativeFiles && (
            <Button size="lg" onClick={shareFile} disabled={busy === "native"}>
              {busy === "native" ? <Loader2 className="animate-spin" /> : <Smartphone />} Share PDF file…
            </Button>
          )}

          {canCreate ? (
            <section className="flex flex-col gap-3 rounded-lg border p-3">
              <p className="flex items-center gap-2 font-medium">
                <Link2 className="size-4" /> Private link
              </p>
              {!created ? (
                <div className="flex items-end gap-2">
                  <label className="flex flex-1 flex-col gap-1 text-sm">
                    Expires after
                    <NativeSelect value={days} onChange={(e) => setDays(e.target.value)} aria-label="Link expires after">
                      {DAY_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d} day{d > 1 ? "s" : ""}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                  <Button onClick={createLink} disabled={busy === "create"}>
                    {busy === "create" ? <Loader2 className="animate-spin" /> : <Link2 />} Create link
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <Input readOnly value={created.url} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
                  <p className="text-xs text-muted-foreground">
                    Expires {formatDateTime(created.expiresAt, timeZone)}. Anyone with the link can open the PDF until then. This is the only time the
                    full link is shown.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button onClick={copy}>
                      {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
                    </Button>
                    <Button variant="outline" asChild>
                      <a href={mailto}>
                        <Mail /> Email
                      </a>
                    </Button>
                  </div>
                </div>
              )}
            </section>
          ) : (
            <p className="text-sm text-muted-foreground">This version was amended, so new links can&apos;t be created. Share the newest version instead.</p>
          )}

          {links.length > 0 && (
            <section className="flex flex-col gap-2">
              <p className="text-sm font-medium">Links for this note</p>
              <ul className="flex flex-col divide-y rounded-lg border text-sm">
                {links.map((l) => {
                  const state = l.state;
                  return (
                    <li key={l.id} className="flex items-center justify-between gap-2 p-2.5">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2">
                          <Badge variant={state === "active" ? "signed" : "muted"}>{state === "active" ? "Active" : state === "expired" ? "Expired" : "Revoked"}</Badge>
                          <span className="truncate text-muted-foreground">by {l.createdBy}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Created {formatDateTime(l.createdAt, timeZone)} · {state === "active" ? "expires" : state === "expired" ? "expired" : "revoked"}{" "}
                          {formatDateTime(state === "revoked" ? l.revokedAt! : l.expiresAt, timeZone)} · opened {l.accessCount}×
                        </p>
                      </div>
                      {state === "active" && (
                        <Button size="sm" variant="ghost" onClick={() => revoke(l.id)} disabled={busy === l.id} aria-label="Revoke link">
                          {busy === l.id ? <Loader2 className="animate-spin" /> : <XCircle />} Revoke
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
