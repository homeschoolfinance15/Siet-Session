"use client";
import * as React from "react";
import { toast } from "sonner";
import { Keyboard, Loader2, Mic, RefreshCw, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Alert } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { uploadToStorage } from "@/lib/storage/client";
import { STORAGE_MESSAGE, type StorageDriverName } from "@/lib/storage/types";
import { clipsToWav } from "@/lib/audio/wav";
import { applyConflicts, mergeAiResult, type MergeConflict } from "@/lib/ai/merge";
import { CHOICE_FIELDS, CHOICE_LIST_IDS, choiceLabel, noteFieldLabel, type NoteForm } from "@/lib/schema/note-form";
import { useNoteForm } from "@/components/note-form-provider";
import type { CollabEntry, SessionNote } from "@/lib/schema/sessionNote";
import { getIn, isFilled, noteLeafPaths } from "@/lib/schema/paths";
import type { EditorApi } from "./session-editor";
import { VoiceRecorder, type Clip } from "./voice-recorder";

type AiFailure = { error: string; code?: string; retryable?: boolean };

const showEntry = (form: NoteForm, e: CollabEntry) =>
  [
    e.with ? choiceLabel(form, "collab_with", e.with) : null,
    e.provider_type ? choiceLabel(form, "related_providers", e.provider_type) : null,
    ...e.goals.map((g) => g.goal_text),
    e.description,
  ]
    .filter(Boolean)
    .join(" – ") || "(blank entry)";

function show(form: NoteForm, c: MergeConflict, v: unknown): string {
  if (c.path === "collaboration_log") return (v as CollabEntry[]).map((e) => showEntry(form, e)).join("; ");
  if (v == null) return "—";
  const list = CHOICE_LIST_IDS.find((id) => CHOICE_FIELDS[id] === c.path.replace(/\.\d+\./, ".*."));
  const name = (x: unknown) => (list ? choiceLabel(form, list, String(x)) : String(x));
  return Array.isArray(v) ? v.map(name).join(", ") : name(v);
}

export function DescribePanel({
  api,
  sessionId,
  childId,
  driver,
  initialTranscript,
  startOpen,
}: {
  api: EditorApi;
  sessionId: string;
  childId: string;
  driver: StorageDriverName | null;
  initialTranscript: string;
  startOpen: boolean;
}) {
  const form = useNoteForm();
  const [open, setOpen] = React.useState(startOpen);
  const [tab, setTab] = React.useState("type");
  const [text, setText] = React.useState(initialTranscript);
  const [clips, setClips] = React.useState<Clip[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [failure, setFailure] = React.useState<(AiFailure & { action: "parse" | "transcribe" }) | null>(null);
  const [pendingMerge, setPendingMerge] = React.useState<{
    note: SessionNote;
    aiFilled: string[];
    incoming: SessionNote;
    conflicts: MergeConflict[];
    accept: Set<string>;
  } | null>(null);
  const textRef = React.useRef<HTMLTextAreaElement>(null);

  const hasTeacherData = noteLeafPaths(api.note).some((p) => isFilled(getIn(api.note, p)) && !api.aiFilled.includes(p));

  async function transcribe() {
    setFailure(null);
    if (!driver) {
      setFailure({ error: `${STORAGE_MESSAGE} You can still type the description instead.`, action: "transcribe" });
      return;
    }
    try {
      setBusy("Preparing audio…");
      const wav = await clipsToWav(clips.map((c) => c.blob));
      setBusy("Uploading…");
      const { pathname } = await uploadToStorage({
        driver,
        pathname: `children/${childId}/sessions/${sessionId}/audio/recording-${Date.now()}.wav`,
        file: wav,
        contentType: "audio/wav",
        payload: { kind: "audio", sessionId },
      });
      setBusy("Transcribing…");
      const res = await fetch(`/api/sessions/${sessionId}/ai/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pathname }),
      });
      const json = await res.json().catch(() => ({ error: "Transcription failed" }));
      if (!res.ok || !json.ok) {
        setFailure({ ...json, action: "transcribe" });
        return;
      }
      setText((t) => (t.trim() ? `${t.trim()}\n\n${json.text}` : json.text));
      clips.forEach((c) => URL.revokeObjectURL(c.url));
      setClips([]);
      setTab("type");
      toast.success("Transcribed. Check the text and fix any mistakes, then tap Fill out form.");
      window.setTimeout(() => textRef.current?.focus(), 100);
    } catch (e) {
      setFailure({
        error: e instanceof Error && /decode|audio/i.test(e.message) ? "This recording couldn't be processed. Please record again." : e instanceof Error ? e.message : "Transcription failed",
        retryable: true,
        action: "transcribe",
      });
    } finally {
      setBusy(null);
    }
  }

  async function fill() {
    setFailure(null);
    if (text.trim().length < 10) {
      setFailure({ error: "Describe the session in a few sentences first.", action: "parse" });
      return;
    }
    setBusy("Filling out the form…");
    try {
      const res = await fetch(`/api/sessions/${sessionId}/ai/parse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const json = await res.json().catch(() => ({ error: "The AI request failed." }));
      if (!res.ok || !json.ok) {
        setFailure({ ...json, action: "parse" });
        return;
      }
      const merged = mergeAiResult(api.note, api.aiFilled, json.note as SessionNote);
      if (merged.conflicts.length) {
        setPendingMerge({ ...merged, incoming: json.note, accept: new Set() });
      } else {
        api.replace(merged.note, merged.aiFilled);
        finish(merged.aiFilled.length);
      }
    } catch {
      setFailure({ error: "Couldn't reach the server. Check your connection and try again.", retryable: true, action: "parse" });
    } finally {
      setBusy(null);
    }
  }

  function finish(n: number) {
    setOpen(false);
    toast.success(n ? `AI filled ${n} field${n > 1 ? "s" : ""}. Please review the purple fields.` : "AI didn't find anything new to fill.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed bg-card p-3">
        <p className="text-sm text-muted-foreground">Want AI to fill in more? Add to your description by typing or speaking.</p>
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <RefreshCw /> Re-run AI
        </Button>
      </div>
    );
  }

  return (
    <section aria-labelledby="describe-title" className="rounded-xl border border-ai-border bg-card shadow-sm">
      <div className="flex items-start justify-between gap-3 border-b bg-ai-bg/60 px-4 py-3">
        <div>
          <h2 id="describe-title" className="flex items-center gap-2 font-semibold text-ai-fg">
            <Sparkles className="size-4" /> Complete session report
          </h2>
          <p className="text-sm text-muted-foreground">Describe the session in your own words. AI fills the form, then you review and sign.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)} aria-label="Fill the form manually instead">
          <X /> <span className="hidden sm:inline">Fill manually</span>
        </Button>
      </div>
      <div className="flex flex-col gap-4 p-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full">
            <TabsTrigger value="type">
              <Keyboard /> Type
            </TabsTrigger>
            <TabsTrigger value="voice">
              <Mic /> Voice
            </TabsTrigger>
          </TabsList>
          <TabsContent value="voice">
            <VoiceRecorder clips={clips} setClips={setClips} onTranscribe={transcribe} busy={busy} />
          </TabsContent>
          <TabsContent value="type" forceMount className="data-[state=inactive]:hidden">
            <Textarea
              ref={textRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              maxLength={20000}
              aria-label="Session description"
              placeholder="e.g. We did table work during centers. I modeled asking for a turn with the blocks and she used 'my turn' 4 out of 5 times with a verbal prompt. She was engaged with support. I told her classroom teacher about the visual cards. Next time I'll fade the prompt."
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Say what you did, how much help the child needed, and what the child did. Include numbers. Names are removed before anything is sent to the AI.
            </p>
          </TabsContent>
        </Tabs>

        {failure && (
          <Alert variant={failure.code === "NO_KEY" ? "warning" : "destructive"}>
            <div className="flex w-full flex-col gap-2">
              <p>{failure.error}</p>
              <div className="flex flex-wrap gap-2">
                {failure.retryable && (
                  <Button size="sm" variant="outline" onClick={() => (failure.action === "parse" ? fill() : transcribe())} disabled={!!busy}>
                    <RefreshCw /> Try again
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                  Fill the form manually
                </Button>
              </div>
            </div>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button size="lg" onClick={fill} disabled={!!busy || text.trim().length < 10}>
            {busy && !clips.length ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {busy && !clips.length ? busy : "Fill out form"}
          </Button>
          {hasTeacherData && <p className="text-xs text-muted-foreground">You&apos;ll be asked before anything you entered is replaced.</p>}
        </div>
      </div>

      <Dialog open={!!pendingMerge} onOpenChange={(o) => !o && setPendingMerge(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace your edits?</DialogTitle>
            <DialogDescription>The AI suggests different values for fields you already filled in. Choose which ones to replace.</DialogDescription>
          </DialogHeader>
          <ul className="flex max-h-[50dvh] flex-col gap-2 overflow-y-auto">
            {pendingMerge?.conflicts.map((c) => {
              const on = pendingMerge.accept.has(c.path);
              return (
                <li key={c.path}>
                  <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-5 accent-[var(--primary)]"
                      checked={on}
                      onChange={() =>
                        setPendingMerge((m) => {
                          if (!m) return m;
                          const a = new Set(m.accept);
                          if (on) a.delete(c.path);
                          else a.add(c.path);
                          return { ...m, accept: a };
                        })
                      }
                    />
                    <span className="min-w-0">
                      <b>{noteFieldLabel(form, c.path)}</b>
                      <span className="block text-muted-foreground">Yours: {show(form, c, c.current)}</span>
                      <span className="block text-ai-fg">AI: {show(form, c, c.incoming)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                if (!pendingMerge) return;
                api.replace(pendingMerge.note, pendingMerge.aiFilled);
                setPendingMerge(null);
                finish(pendingMerge.aiFilled.length);
              }}
            >
              Keep all mine
            </Button>
            <Button
              onClick={() => {
                if (!pendingMerge) return;
                const accepted = pendingMerge.conflicts.filter((c) => pendingMerge.accept.has(c.path));
                const r = applyConflicts(pendingMerge.note, pendingMerge.aiFilled, pendingMerge.incoming, accepted);
                api.replace(r.note, r.aiFilled);
                setPendingMerge(null);
                finish(r.aiFilled.length);
              }}
            >
              Apply ({pendingMerge?.accept.size ?? 0} replaced)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
