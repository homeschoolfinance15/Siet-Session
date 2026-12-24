"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, FileText, Loader2, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Alert } from "@/components/ui/alert";
import { buildSessionNarrativeAction, deleteSessionNarrativeAction, saveSessionNarrativeAction } from "@/lib/actions/narrative";
import { flushDraft } from "@/lib/draft-flush";
import { useOrg } from "@/components/org-provider";
import { formatDateTime } from "@/lib/utils";

type Mode = { kind: "view" } | { kind: "edit"; text: string; fresh: boolean; thin?: boolean };

/**
 * Session narrative: built from the form's answers with fixed rules (no AI), then reviewed,
 * edited and approved by the teacher. Printed as the last section of the PDF when the note is signed.
 */
export function SessionNarrativeCard({
  sessionId,
  initial,
  canEdit,
  signed = false,
}: {
  sessionId: string;
  initial: { text: string; updatedAt: string; updatedBy: string | null } | null;
  canEdit: boolean;
  /** Signed notes: the narrative is in the signed PDF and can only change through an amendment. */
  signed?: boolean;
}) {
  const { timeZone } = useOrg();
  const router = useRouter();
  const [saved, setSaved] = React.useState(initial);
  const [mode, setMode] = React.useState<Mode>({ kind: "view" });
  const [busy, setBusy] = React.useState<null | "build" | "save" | "delete">(null);

  async function build() {
    setBusy("build");
    try {
      await flushDraft(); // use the latest answers, not the last autosave
      const r = await buildSessionNarrativeAction(sessionId);
      if (!r.ok) return void toast.error(r.error);
      setMode({ kind: "edit", text: r.text, fresh: true, thin: r.thin });
    } finally {
      setBusy(null);
    }
  }
  async function save(text: string) {
    setBusy("save");
    try {
      const r = await saveSessionNarrativeAction(sessionId, text);
      if (!r.ok) return void toast.error(r.error);
      setSaved({ text: text.trim(), updatedAt: r.updatedAt, updatedBy: null });
      setMode({ kind: "view" });
      toast.success("Narrative saved");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }
  async function remove() {
    if (!window.confirm("Delete this narrative? You can build a new one any time.")) return;
    setBusy("delete");
    try {
      const r = await deleteSessionNarrativeAction(sessionId);
      if (!r.ok) return void toast.error(r.error);
      setSaved(null);
      setMode({ kind: "view" });
      toast.success("Narrative deleted");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="narrative-title" className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="narrative-title" className="font-semibold">
            Session narrative
          </h2>
          <p className="text-xs text-muted-foreground">
            {signed
              ? "Printed at the end of the signed PDF. To change it, use Amend."
              : "Built from the answers in the form below (no AI). Goes at the end of the note's PDF when you sign."}
          </p>
        </div>
        {canEdit && mode.kind === "view" && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={saved ? "outline" : "default"} onClick={build} disabled={!!busy}>
              {busy === "build" ? <Loader2 className="animate-spin" /> : saved ? <RotateCcw /> : <FileText />}
              {saved ? "Rebuild from form" : "Build narrative"}
            </Button>
            {saved && (
              <>
                <Button size="sm" variant="outline" onClick={() => setMode({ kind: "edit", text: saved.text, fresh: false })} disabled={!!busy}>
                  <Pencil /> Edit
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={remove} disabled={!!busy}>
                  {busy === "delete" ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {mode.kind === "edit" ? (
        <div className="flex flex-col gap-3">
          {mode.fresh && (
            <Alert variant={mode.thin ? "warning" : "info"}>
              {mode.thin
                ? "Most of the form is still empty, so this is short. Fill in more of the form and build again, or edit it here."
                : saved
                  ? "New draft from the form. It replaces the saved narrative only when you approve it."
                  : "Draft from the form. Review and edit it, then approve to save."}
            </Alert>
          )}
          <Textarea
            aria-label="Session narrative"
            rows={10}
            value={mode.text}
            maxLength={8000}
            onChange={(e) => setMode({ ...mode, text: e.target.value })}
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setMode({ kind: "view" })} disabled={!!busy}>
              Cancel
            </Button>
            <Button onClick={() => save(mode.text)} disabled={!!busy || !mode.text.trim()}>
              {busy === "save" ? <Loader2 className="animate-spin" /> : <Check />}
              {mode.fresh ? "Approve & save" : "Save changes"}
            </Button>
          </div>
        </div>
      ) : saved ? (
        <div className="flex flex-col gap-2">
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{saved.text}</p>
          <p className="text-xs text-muted-foreground">
            Saved {formatDateTime(new Date(saved.updatedAt), timeZone)}
            {saved.updatedBy ? ` by ${saved.updatedBy}` : ""}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {canEdit ? "No narrative yet. Fill in the form, then tap “Build narrative”." : signed ? "This note was signed without a narrative." : "No narrative yet."}
        </p>
      )}
    </section>
  );
}
