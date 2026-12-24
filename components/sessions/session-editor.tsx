"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, CloudOff, Loader2, PenLine, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { ChipMulti, FieldShell, FormSection, NumberField, Segmented, YesNo } from "@/components/form/controls";
import {
  FORMAT_TYPES,
  MAKE_UP_REASONS,
  SESSION_TYPES,
  coerceSessionNote,
  upgradeDraftNote,
  type SessionNote,
} from "@/lib/schema/sessionNote";
import {
  FORMAT_LABELS,
  MAKE_UP_REASON_LABELS,
  SESSION_TYPE_LABELS,
  fieldAnchorId,
} from "@/lib/schema/labels";
import { NOTE_SECTION_IDS, choiceLabel, noteFieldLabel, shownChoices, showsSection, type ChoiceList, type NoteSectionId } from "@/lib/schema/note-form";
import { useNoteForm } from "@/components/note-form-provider";
import { clearAiPaths, getIn, isFilled, setIn } from "@/lib/schema/paths";
import { CollaborationLogSection, LegacyCollaborationSection, collabGoalOptions } from "./collaboration-log";
import { validateForSigning, type SigningCheck } from "@/lib/validation/signing";
import { cn, durationMinutes } from "@/lib/utils";
import { registerDraftFlush } from "@/lib/draft-flush";

export type EditorHeader = {
  startTime: string;
  endTime: string;
  mandateMinutes: number | null;
  indirectMinutes: number | null;
};

export type ChildGoalOption = { id: string; area: string; text: string };

export type EditorApi = {
  note: SessionNote;
  aiFilled: string[];
  /** Replace note + AI highlight list (used after an AI parse/merge). */
  replace: (note: SessionNote, aiFilled: string[]) => void;
  flush: () => Promise<boolean>;
  /** Server `updatedAt` after the most recent successful save. */
  serverStamp: () => string;
};

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error" | "locked";

const backupKey = (id: string) => `seit:draft:${id}`;

export function scrollToField(path: string) {
  const el = document.getElementById(fieldAnchorId(path));
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  const focusable = el.querySelector<HTMLElement>("input,textarea,select,button[role=radio],button[role=checkbox],button");
  window.setTimeout(() => focusable?.focus({ preventScroll: true }), 350);
  el.animate?.([{ boxShadow: "0 0 0 3px var(--ring)" }, { boxShadow: "0 0 0 0 transparent" }], { duration: 1400 });
}

export function SessionEditor({
  sessionId,
  initialNote,
  initialAiFilled,
  serverUpdatedAt,
  header,
  goals,
  readOnly = false,
  topSlot,
  bottomSlot,
  onSignRequest,
}: {
  sessionId: string;
  initialNote: SessionNote;
  initialAiFilled: string[];
  serverUpdatedAt: string;
  header: EditorHeader;
  goals: ChildGoalOption[];
  readOnly?: boolean;
  /** Rendered above the form (e.g. AI describe panel). Receives the editor API. */
  topSlot?: (api: EditorApi) => React.ReactNode;
  /** Rendered after the last form section, above the sign bar (e.g. the session narrative). */
  bottomSlot?: React.ReactNode;
  /** Called when the note passed validation and the teacher confirmed warnings. */
  onSignRequest?: (api: EditorApi) => void;
}) {
  const form = useNoteForm();
  const [note, setNote] = React.useState<SessionNote>(initialNote);
  // A hidden section that already had answers stays open while they are being removed.
  const [kept] = React.useState(() => NOTE_SECTION_IDS.filter((id) => showsSection(form, id, initialNote)));
  const shows = (id: NoteSectionId) => kept.includes(id) || showsSection(form, id, note);
  const choices = (list: ChoiceList, used: (string | null)[]) => {
    const shown = shownChoices(form, list, used);
    return { options: shown.map((c) => c.value), labels: Object.fromEntries(shown.map((c) => [c.value, c.label])) };
  };
  const [aiFilled, setAiFilled] = React.useState<string[]>(initialAiFilled);
  const [saveState, setSaveState] = React.useState<SaveState>("idle");
  // Once the teacher tries to sign, problems are shown and kept live as they edit.
  const [signAttempted, setSignAttempted] = React.useState(false);
  const [warnConfirm, setWarnConfirm] = React.useState(false);
  const [reviewedNotes, setReviewedNotes] = React.useState<number[]>([]);
  const firstRender = React.useRef(true);
  const timer = React.useRef<number | null>(null);
  const latest = React.useRef({ note, aiFilled });
  const dirty = React.useRef(false);
  const inflight = React.useRef<Promise<boolean> | null>(null);
  const serverStamp = React.useRef(serverUpdatedAt);
  React.useEffect(() => {
    latest.current = { note, aiFilled };
  }, [note, aiFilled]);
  React.useEffect(() => {
    if (new Date(serverUpdatedAt) > new Date(serverStamp.current)) serverStamp.current = serverUpdatedAt;
  }, [serverUpdatedAt]);

  // Restore an unsynced local backup (e.g. phone locked before autosave reached the server).
  React.useEffect(() => {
    if (readOnly) return;
    try {
      const raw = localStorage.getItem(backupKey(sessionId));
      if (!raw) return;
      const b = JSON.parse(raw) as { note: SessionNote; aiFilled: string[]; ts: number };
      if (b.ts > new Date(serverUpdatedAt).getTime()) {
        // Restoring from localStorage (an external store) after hydration is intentional.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setNote(upgradeDraftNote(coerceSessionNote(b.note)));
        setAiFilled((b.aiFilled ?? []).filter((p) => !p.startsWith("collaboration.")));
        toast.info("Restored changes that hadn't been saved yet.");
      } else {
        localStorage.removeItem(backupKey(sessionId));
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = React.useCallback(
    async (keepalive = false): Promise<boolean> => {
      if (readOnly) return true;
      if (inflight.current && !keepalive) await inflight.current;
      if (!dirty.current) return true;
      dirty.current = false;
      const { note: n, aiFilled: a } = latest.current;
      setSaveState("saving");
      const p = (async () => {
        try {
          const res = await fetch(`/api/sessions/${sessionId}/draft`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ formData: n, aiFilledFields: a }),
            keepalive,
          });
          if (res.status === 409) {
            setSaveState("locked");
            return false;
          }
          if (!res.ok) throw new Error(String(res.status));
          const body = (await res.json().catch(() => null)) as { updatedAt?: string } | null;
          if (body?.updatedAt) serverStamp.current = body.updatedAt;
          if (!dirty.current) {
            setSaveState("saved");
            try {
              localStorage.removeItem(backupKey(sessionId));
            } catch {}
          }
          return true;
        } catch {
          dirty.current = true;
          setSaveState("error");
          return false;
        }
      })();
      inflight.current = p;
      const r = await p;
      inflight.current = null;
      return r;
    },
    [readOnly, sessionId],
  );

  // Other cards on the page (session narrative) can ask for an immediate save.
  React.useEffect(() => {
    registerDraftFlush(async () => {
      if (timer.current) window.clearTimeout(timer.current);
      return save();
    });
    return () => registerDraftFlush(null);
  }, [save]);

  // Debounced autosave + immediate local backup on every change.
  React.useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (readOnly) return;
    dirty.current = true;
    // This effect syncs edits to localStorage and the server; the indicator is part of that sync.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaveState("dirty");
    try {
      localStorage.setItem(backupKey(sessionId), JSON.stringify({ note, aiFilled, ts: Date.now() }));
    } catch {}
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 900);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [note, aiFilled, readOnly, save, sessionId]);

  // Retry after errors; flush when the tab is hidden or closed.
  React.useEffect(() => {
    if (readOnly) return;
    const onHide = () => {
      if (document.visibilityState === "hidden" && dirty.current) void save(true);
    };
    const onPageHide = () => {
      if (dirty.current) void save(true);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        void save(true);
        e.preventDefault();
      }
    };
    const onOnline = () => dirty.current && void save();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("online", onOnline);
    const retry = window.setInterval(() => {
      if (dirty.current && navigator.onLine) void save();
    }, 8000);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("online", onOnline);
      window.clearInterval(retry);
    };
  }, [readOnly, save]);

  const check: SigningCheck | null = React.useMemo(
    () => (signAttempted ? validateForSigning(note, { startTime: header.startTime, endTime: header.endTime, mandateMinutes: header.mandateMinutes, indirectMinutes: header.indirectMinutes }, form) : null),
    [signAttempted, note, form, header.startTime, header.endTime, header.mandateMinutes, header.indirectMinutes],
  );

  const update = React.useCallback((path: string, value: unknown) => {
    setNote((n) => setIn(n, path, value));
    setAiFilled((a) => clearAiPaths(a, path));
  }, []);
  const confirmAi = (path: string) => setAiFilled((a) => clearAiPaths(a, path));
  const isAi = (...paths: string[]) => paths.some((p) => aiFilled.includes(p));
  const err = (path: string) => check?.errors[path];
  const warn = (path: string) => check?.warnings.find((w) => w.path === path)?.message;

  const api: EditorApi = {
    note,
    aiFilled,
    replace: (n, a) => {
      setNote(n);
      setAiFilled(a);
    },
    flush: async () => {
      if (timer.current) window.clearTimeout(timer.current);
      return save();
    },
    serverStamp: () => serverStamp.current,
  };

  const runSignCheck = () => {
    const c = validateForSigning(note, header, form);
    setSignAttempted(true);
    const errorPaths = Object.keys(c.errors);
    if (errorPaths.length) {
      toast.error(`Fix ${errorPaths.length} item${errorPaths.length > 1 ? "s" : ""} before signing`);
      scrollToField(errorPaths[0]!);
      return;
    }
    if (c.warnings.length && !warnConfirm) {
      setWarnConfirm(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    onSignRequest?.(api);
  };

  const missing = note.ai_meta.missing_fields;
  const reviewerNotes = note.ai_meta.notes_for_reviewer;
  const aiCount = aiFilled.length;
  const dur = durationMinutes(header.startTime, header.endTime);
  const dis = readOnly;

  return (
    <div className="flex flex-col gap-4">
      {/* The API's callbacks read refs only when invoked from event handlers, never during render. */}
      {/* eslint-disable-next-line react-hooks/refs */}
      {topSlot?.(api)}

      {/* ----- Review checklist ----- */}
      {(missing.length > 0 || reviewerNotes.length > 0 || aiCount > 0) && !readOnly && (
        <div className="rounded-xl border border-ai-border bg-ai-bg/60 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold text-ai-fg">
              <Sparkles className="size-4" /> Review the AI draft
            </p>
            {aiCount > 0 && (
              <Button size="sm" variant="outline" onClick={() => setAiFilled([])}>
                <CheckCircle2 /> Confirm all {aiCount} AI field{aiCount > 1 ? "s" : ""}
              </Button>
            )}
          </div>
          {aiCount > 0 && (
            <p className="mb-3 text-sm text-muted-foreground">
              Purple fields were filled by AI. Check each one; editing or tapping <b>AI · confirm</b> clears the highlight.
            </p>
          )}
          {missing.length > 0 && (
            <>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Not found in your description</p>
              <ul className="mb-3 flex flex-col gap-1">
                {missing.map((p) => {
                  const done = isFilled(getIn(note, p.replace(/\[(\d+)\]/g, ".$1")));
                  return (
                    <li key={p}>
                      <button
                        type="button"
                        onClick={() => scrollToField(p)}
                        className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-card"
                      >
                        {done ? <CheckCircle2 className="size-4 text-signed" /> : <CircleDashed className="size-4 text-muted-foreground" />}
                        <span className={cn(done && "text-muted-foreground line-through")}>{noteFieldLabel(form, p)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {reviewerNotes.length > 0 && (
            <>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Double-check</p>
              <ul className="flex flex-col gap-1">
                {reviewerNotes.map((t, i) => {
                  const done = reviewedNotes.includes(i);
                  return (
                    <li key={i}>
                      <label className="flex min-h-9 cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-card">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 accent-[var(--primary)]"
                          checked={done}
                          onChange={() => setReviewedNotes((r) => (done ? r.filter((x) => x !== i) : [...r, i]))}
                        />
                        <span className={cn(done && "text-muted-foreground line-through")}>{t}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}

      {check && (Object.keys(check.errors).length > 0 || (warnConfirm && check.warnings.length > 0)) && (
        <Alert variant={Object.keys(check.errors).length ? "destructive" : "warning"}>
          <AlertTriangle />
          <div className="flex w-full flex-col gap-2">
            {Object.keys(check.errors).length > 0 ? (
              <>
                <p className="font-semibold">Before you can sign:</p>
                <ul className="flex flex-col gap-0.5">
                  {Object.entries(check.errors).map(([p, m]) => (
                    <li key={p}>
                      <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => scrollToField(p)}>
                        {m}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p className="font-semibold">Please confirm before signing:</p>
                <ul className="flex flex-col gap-0.5">
                  {check.warnings.map((w) => (
                    <li key={w.path}>
                      <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => scrollToField(w.path)}>
                        {w.message}
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" onClick={() => onSignRequest?.(api)}>
                    Continue to sign anyway
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setWarnConfirm(false)}>
                    Go back and fix
                  </Button>
                </div>
              </>
            )}
          </div>
        </Alert>
      )}

      {/* ----- Type / format / make-up / shortened (header block of the paper form) ----- */}
      <FormSection id="sec-session" title="SESSION" caption={dur != null && dur > 0 ? `${dur} min session` : undefined}>
        <div className="grid gap-5 sm:grid-cols-2">
          <FieldShell anchor="field-session_type" label="Type" ai={isAi("session_type")} onConfirmAi={() => confirmAi("session_type")} error={err("session_type")}>
            <Segmented options={SESSION_TYPES} labels={SESSION_TYPE_LABELS} value={note.session_type} onChange={(v) => update("session_type", v)} ariaLabel="Session type" disabled={dis} />
          </FieldShell>
          <FieldShell anchor="field-format-type" label="Format" ai={isAi("format.type")} onConfirmAi={() => confirmAi("format.type")} error={err("format.type")}>
            <Segmented options={FORMAT_TYPES} labels={FORMAT_LABELS} value={note.format.type} onChange={(v) => update("format.type", v)} ariaLabel="Format" disabled={dis} />
          </FieldShell>
        </div>
        {note.format.type === "group" && (
          <FieldShell anchor="field-format-group_size" label="Group of" labelFor="group_size" ai={isAi("format.group_size")} onConfirmAi={() => confirmAi("format.group_size")} error={err("format.group_size")}>
            <NumberField id="group_size" value={note.format.group_size} onChange={(v) => update("format.group_size", v)} min={2} max={30} suffix="children" disabled={dis} />
          </FieldShell>
        )}

        <div className="grid gap-5 border-t pt-4 sm:grid-cols-2">
          <div className="flex flex-col gap-4">
            <FieldShell anchor="field-make_up_session-is_make_up" label="Make-up session" ai={isAi("make_up_session.is_make_up")} onConfirmAi={() => confirmAi("make_up_session.is_make_up")}>
              <YesNo value={note.make_up_session.is_make_up} onChange={(v) => update("make_up_session.is_make_up", !!v)} ariaLabel="Make-up session" allowNull={false} disabled={dis} />
            </FieldShell>
            {note.make_up_session.is_make_up && (
              <>
                <FieldShell anchor="field-make_up_session-missed_session_date" label="Date of missed session" labelFor="missed_date" ai={isAi("make_up_session.missed_session_date")} onConfirmAi={() => confirmAi("make_up_session.missed_session_date")} error={err("make_up_session.missed_session_date")}>
                  <Input id="missed_date" type="date" value={note.make_up_session.missed_session_date ?? ""} onChange={(e) => update("make_up_session.missed_session_date", e.target.value || null)} className="w-48" disabled={dis} />
                </FieldShell>
                <FieldShell anchor="field-make_up_session-reason" label="Reason" ai={isAi("make_up_session.reason")} onConfirmAi={() => confirmAi("make_up_session.reason")} error={err("make_up_session.reason")}>
                  <Segmented options={MAKE_UP_REASONS} labels={MAKE_UP_REASON_LABELS} value={note.make_up_session.reason} onChange={(v) => update("make_up_session.reason", v)} ariaLabel="Make-up reason" disabled={dis} />
                </FieldShell>
              </>
            )}
          </div>
          <div className="flex flex-col gap-4">
            <FieldShell anchor="field-session_shortened-is_shortened" label="Session shortened" ai={isAi("session_shortened.is_shortened")} onConfirmAi={() => confirmAi("session_shortened.is_shortened")} error={err("session_shortened.is_shortened")} warning={warn("session_shortened.is_shortened")}>
              <YesNo value={note.session_shortened.is_shortened} onChange={(v) => update("session_shortened.is_shortened", !!v)} ariaLabel="Session shortened" allowNull={false} disabled={dis} />
            </FieldShell>
            {note.session_shortened.is_shortened && (
              <>
                <FieldShell anchor="field-session_shortened-face_to_face_minutes" label="Face-to-face minutes" labelFor="f2f" ai={isAi("session_shortened.face_to_face_minutes")} onConfirmAi={() => confirmAi("session_shortened.face_to_face_minutes")} error={err("session_shortened.face_to_face_minutes")}>
                  <NumberField id="f2f" value={note.session_shortened.face_to_face_minutes} onChange={(v) => update("session_shortened.face_to_face_minutes", v)} min={0} max={600} suffix="min" disabled={dis} />
                </FieldShell>
                <FieldShell anchor="field-session_shortened-reason" label="Reason (required)" labelFor="short_reason" ai={isAi("session_shortened.reason")} onConfirmAi={() => confirmAi("session_shortened.reason")} error={err("session_shortened.reason")}>
                  <Input id="short_reason" value={note.session_shortened.reason ?? ""} onChange={(e) => update("session_shortened.reason", e.target.value || null)} maxLength={1000} disabled={dis} />
                </FieldShell>
              </>
            )}
          </div>
        </div>
      </FormSection>

      {/* ----- IEP goal areas + goal addressed ----- */}
      <FormSection id="sec-goals" title={form.sections.goal_areas.title} caption={form.sections.goal_areas.caption}>
        <FieldShell anchor="field-goal_areas-selected" ai={isAi("goal_areas.selected")} onConfirmAi={() => confirmAi("goal_areas.selected")} error={err("goal_areas.selected")} warning={warn("goal_areas.selected")}>
          <ChipMulti {...choices("goal_areas", note.goal_areas.selected)} value={note.goal_areas.selected} onChange={(v) => update("goal_areas.selected", v)} ariaLabel="IEP goal areas" disabled={dis} />
        </FieldShell>
        {note.goal_areas.selected.includes("other") && (
          <FieldShell anchor="field-goal_areas-other_text" label="Other goal area" labelFor="ga_other" ai={isAi("goal_areas.other_text")} onConfirmAi={() => confirmAi("goal_areas.other_text")} error={err("goal_areas.other_text")}>
            <Input id="ga_other" value={note.goal_areas.other_text ?? ""} onChange={(e) => update("goal_areas.other_text", e.target.value || null)} maxLength={300} disabled={dis} />
          </FieldShell>
        )}
        {note.goals_addressed.map((g, i) => (
          <FieldShell
            key={i}
            anchor={`field-goals_addressed-${i}`}
            label={note.goals_addressed.length > 1 ? `IEP goal or objective addressed (#${i + 1})` : "IEP goal or objective addressed"}
            labelFor={`goal_text_${i}`}
            ai={isAi(`goals_addressed.${i}.goal_text`)}
            onConfirmAi={() => confirmAi(`goals_addressed.${i}.goal_text`)}
            error={err(`goals_addressed.${i}.goal_text`)}
            warning={warn(`goals_addressed.${i}.goal_text`)}
          >
            {goals.length > 0 && !dis && (
              <NativeSelect
                aria-label="Choose from this child's IEP goals"
                value={g.child_goal_id ?? ""}
                onChange={(e) => {
                  const id = e.target.value || null;
                  const goal = goals.find((x) => x.id === id);
                  let n = setIn(note, `goals_addressed.${i}.child_goal_id`, id);
                  if (goal) {
                    n = setIn(n, `goals_addressed.${i}.goal_text`, goal.text);
                    if (!n.goal_areas.selected.includes(goal.area)) n = setIn(n, "goal_areas.selected", [...n.goal_areas.selected, goal.area]);
                  }
                  setNote(n);
                  setAiFilled((a) => clearAiPaths(a, `goals_addressed.${i}.goal_text`));
                }}
              >
                <option value="">Choose from IEP goals… (or type below)</option>
                {goals.map((x) => (
                  <option key={x.id} value={x.id}>
                    [{choiceLabel(form, "goal_areas", x.area)}] {x.text.length > 90 ? x.text.slice(0, 90) + "…" : x.text}
                  </option>
                ))}
              </NativeSelect>
            )}
            <Textarea id={`goal_text_${i}`} rows={2} value={g.goal_text} onChange={(e) => update(`goals_addressed.${i}.goal_text`, e.target.value)} maxLength={2000} disabled={dis} placeholder="The IEP goal or objective you worked on" />
            {note.goals_addressed.length > 1 && !dis && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-fit text-muted-foreground"
                onClick={() => {
                  setNote((n) => ({ ...n, goals_addressed: n.goals_addressed.filter((_, j) => j !== i) }));
                  setAiFilled((a) => a.filter((p) => !p.startsWith("goals_addressed.")));
                }}
              >
                <Trash2 /> Remove goal #{i + 1}
              </Button>
            )}
          </FieldShell>
        ))}
        {!dis && note.goals_addressed.length < 3 && (
          <div className="flex flex-col gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => setNote((n) => ({ ...n, goals_addressed: [...n.goals_addressed, { child_goal_id: null, goal_text: "", progress: null }] }))}
            >
              <Plus /> Add another goal
            </Button>
            <p className="text-xs text-muted-foreground">The form expects one IEP goal per note.</p>
          </div>
        )}
      </FormSection>

      {/* ----- Activity / setting ----- */}
      {shows("activity_setting") && (
        <FormSection id="sec-activity" title={form.sections.activity_setting.title} caption={form.sections.activity_setting.caption}>
          <FieldShell anchor="field-activity_setting-selected" ai={isAi("activity_setting.selected")} onConfirmAi={() => confirmAi("activity_setting.selected")} error={err("activity_setting.selected")} warning={warn("activity_setting.selected")}>
            <ChipMulti {...choices("activities", note.activity_setting.selected)} value={note.activity_setting.selected} onChange={(v) => update("activity_setting.selected", v)} ariaLabel="Activity / setting" disabled={dis} />
          </FieldShell>
          <FieldShell anchor="field-activity_setting-description" label="Describe the activity" labelFor="act_desc" ai={isAi("activity_setting.description")} onConfirmAi={() => confirmAi("activity_setting.description")}>
            <Textarea id="act_desc" rows={2} value={note.activity_setting.description ?? ""} onChange={(e) => update("activity_setting.description", e.target.value || null)} maxLength={2000} disabled={dis} />
          </FieldShell>
        </FormSection>
      )}

      {/* ----- Strategies ----- */}
      {shows("strategies_used") && (
        <FormSection id="sec-strategies" title={form.sections.strategies_used.title} caption={form.sections.strategies_used.caption}>
          <FieldShell anchor="field-strategies_used-selected" ai={isAi("strategies_used.selected")} onConfirmAi={() => confirmAi("strategies_used.selected")} error={err("strategies_used.selected")} warning={warn("strategies_used.selected")}>
            <ChipMulti {...choices("strategies", note.strategies_used.selected)} value={note.strategies_used.selected} onChange={(v) => update("strategies_used.selected", v)} ariaLabel="Strategies used" disabled={dis} />
          </FieldShell>
          {note.strategies_used.selected.includes("other") && (
            <FieldShell anchor="field-strategies_used-other_text" label="Other strategy" labelFor="str_other" ai={isAi("strategies_used.other_text")} onConfirmAi={() => confirmAi("strategies_used.other_text")} error={err("strategies_used.other_text")}>
              <Input id="str_other" value={note.strategies_used.other_text ?? ""} onChange={(e) => update("strategies_used.other_text", e.target.value || null)} maxLength={300} disabled={dis} />
            </FieldShell>
          )}
        </FormSection>
      )}

      {/* ----- Support ----- */}
      {shows("support_given") && (
        <FormSection id="sec-support" title={form.sections.support_given.title} caption={form.sections.support_given.caption}>
          <FieldShell anchor="field-support_given-types" label="Type" ai={isAi("support_given.types")} onConfirmAi={() => confirmAi("support_given.types")} error={err("support_given.types")} warning={warn("support_given.types")}>
            <ChipMulti {...choices("support_types", note.support_given.types)} value={note.support_given.types} onChange={(v) => update("support_given.types", v)} ariaLabel="Support type" disabled={dis} />
          </FieldShell>
          <FieldShell anchor="field-support_given-degree" label="Degree" ai={isAi("support_given.degree")} onConfirmAi={() => confirmAi("support_given.degree")} error={err("support_given.degree")} warning={warn("support_given.degree")}>
            <Segmented {...choices("support_degrees", [note.support_given.degree])} value={note.support_given.degree} onChange={(v) => update("support_given.degree", v)} ariaLabel="Support degree" disabled={dis} />
          </FieldShell>
        </FormSection>
      )}

      {/* ----- Outcome ----- */}
      {shows("child_outcome") && (
        <FormSection id="sec-outcome" title={form.sections.child_outcome.title} caption={form.sections.child_outcome.caption}>
          <FieldShell
            anchor="field-child_outcome"
            label="Accuracy / success"
            ai={isAi("child_outcome.accuracy_percent", "child_outcome.successes", "child_outcome.opportunities")}
            onConfirmAi={() => confirmAi("child_outcome")}
            error={err("child_outcome.successes") ?? err("child_outcome")}
            warning={warn("child_outcome")}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <NumberField id="acc_pct" value={note.child_outcome.accuracy_percent} onChange={(v) => update("child_outcome.accuracy_percent", v)} min={0} max={100} integer={false} suffix="%" ariaLabel="Accuracy percent" disabled={dis} />
              <span className="text-sm text-muted-foreground">or</span>
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <NumberField id="successes" value={note.child_outcome.successes} onChange={(v) => update("child_outcome.successes", v)} min={0} max={1000} ariaLabel="Successes" disabled={dis} />
                <span className="text-sm text-muted-foreground">of</span>
                <NumberField id="opps" value={note.child_outcome.opportunities} onChange={(v) => update("child_outcome.opportunities", v)} min={0} max={1000} ariaLabel="Opportunities" suffix="opportunities" disabled={dis} />
              </span>
            </div>
          </FieldShell>
        </FormSection>
      )}

      {/* ----- Engagement ----- */}
      {shows("child_response_engagement") && (
        <FormSection id="sec-engagement" title={form.sections.child_response_engagement.title} caption={form.sections.child_response_engagement.caption}>
          <FieldShell anchor="field-child_response_engagement-selected" ai={isAi("child_response_engagement.selected")} onConfirmAi={() => confirmAi("child_response_engagement.selected")} error={err("child_response_engagement.selected")} warning={warn("child_response_engagement.selected")}>
            <ChipMulti {...choices("engagement", note.child_response_engagement.selected)} value={note.child_response_engagement.selected} onChange={(v) => update("child_response_engagement.selected", v)} ariaLabel="Child response / engagement" disabled={dis} />
          </FieldShell>
          {note.child_response_engagement.selected.includes("other") && (
            <FieldShell anchor="field-child_response_engagement-other_text" label="Other response" labelFor="eng_other" ai={isAi("child_response_engagement.other_text")} onConfirmAi={() => confirmAi("child_response_engagement.other_text")} error={err("child_response_engagement.other_text")}>
              <Input id="eng_other" value={note.child_response_engagement.other_text ?? ""} onChange={(e) => update("child_response_engagement.other_text", e.target.value || null)} maxLength={300} disabled={dis} />
            </FieldShell>
          )}
        </FormSection>
      )}

      {/* ----- Progress ----- */}
      {shows("progress") && (
        <FormSection id="sec-progress" title={form.sections.progress.title} caption={form.sections.progress.caption}>
          {note.goals_addressed.map((g, i) => (
            <FieldShell
              key={i}
              anchor={`field-goals_addressed-${i}-progress`}
              label={note.goals_addressed.length > 1 ? `Goal #${i + 1}${g.goal_text ? `: ${g.goal_text.slice(0, 60)}${g.goal_text.length > 60 ? "…" : ""}` : ""}` : undefined}
              ai={isAi(`goals_addressed.${i}.progress`)}
              onConfirmAi={() => confirmAi(`goals_addressed.${i}.progress`)}
              error={err(`goals_addressed.${i}.progress`)}
              warning={warn(`goals_addressed.${i}.progress`)}
            >
              <Segmented {...choices("progress", [g.progress])} value={g.progress} onChange={(v) => update(`goals_addressed.${i}.progress`, v)} ariaLabel={`Progress toward goal ${i + 1}`} disabled={dis} />
            </FieldShell>
          ))}
          <FieldShell anchor="field-progress_after_break" label="After a break" ai={isAi("progress_after_break")} onConfirmAi={() => confirmAi("progress_after_break")}>
            <Segmented {...choices("progress_after_break", [note.progress_after_break])} value={note.progress_after_break} onChange={(v) => update("progress_after_break", v)} ariaLabel="Progress after a break" disabled={dis} />
          </FieldShell>
        </FormSection>
      )}

      {/* ----- Behavior ----- */}
      {shows("behavior") && (
        <FormSection id="sec-behavior" title={form.sections.behavior.title} caption={form.sections.behavior.caption}>
          <FieldShell anchor="field-behavior-selected" ai={isAi("behavior.selected")} onConfirmAi={() => confirmAi("behavior.selected")} error={err("behavior.selected")} warning={warn("behavior.selected")}>
            <ChipMulti {...choices("behaviors", note.behavior.selected)} value={note.behavior.selected} onChange={(v) => update("behavior.selected", v)} ariaLabel="Behavior" disabled={dis} />
          </FieldShell>
          {note.behavior.selected.includes("other") && (
            <FieldShell anchor="field-behavior-other_text" label="Other behavior" labelFor="beh_other" ai={isAi("behavior.other_text")} onConfirmAi={() => confirmAi("behavior.other_text")} error={err("behavior.other_text")}>
              <Input id="beh_other" value={note.behavior.other_text ?? ""} onChange={(e) => update("behavior.other_text", e.target.value || null)} maxLength={300} disabled={dis} />
            </FieldShell>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <FieldShell anchor="field-behavior-trigger" label="Before (trigger)" labelFor="beh_trigger" ai={isAi("behavior.trigger")} onConfirmAi={() => confirmAi("behavior.trigger")}>
              <Input id="beh_trigger" value={note.behavior.trigger ?? ""} onChange={(e) => update("behavior.trigger", e.target.value || null)} maxLength={1000} disabled={dis} />
            </FieldShell>
            <FieldShell anchor="field-behavior-what_helped" label="What helped" labelFor="beh_helped" ai={isAi("behavior.what_helped")} onConfirmAi={() => confirmAi("behavior.what_helped")}>
              <Input id="beh_helped" value={note.behavior.what_helped ?? ""} onChange={(e) => update("behavior.what_helped", e.target.value || null)} maxLength={1000} disabled={dis} />
            </FieldShell>
          </div>
          <div className="grid gap-5 sm:grid-cols-[1fr_auto]">
            <FieldShell anchor="field-behavior-length" label="Length" ai={isAi("behavior.length")} onConfirmAi={() => confirmAi("behavior.length")}>
              <Segmented {...choices("behavior_lengths", [note.behavior.length])} value={note.behavior.length} onChange={(v) => update("behavior.length", v)} ariaLabel="Behavior length" disabled={dis} />
            </FieldShell>
            <FieldShell anchor="field-behavior-intensity" label="Intensity" ai={isAi("behavior.intensity")} onConfirmAi={() => confirmAi("behavior.intensity")}>
              <Segmented {...choices("intensities", [note.behavior.intensity])} value={note.behavior.intensity} onChange={(v) => update("behavior.intensity", v)} ariaLabel="Behavior intensity" disabled={dis} />
            </FieldShell>
          </div>
        </FormSection>
      )}

      {/* ----- Collaboration ----- */}
      {note.collaboration ? (
        <LegacyCollaborationSection value={note.collaboration} />
      ) : shows("collaboration_log") ? (
        <CollaborationLogSection
          entries={note.collaboration_log}
          onChange={(path, v) => update(path, v)}
          goalOptions={collabGoalOptions(goals, note)}
          ai={isAi("collaboration_log")}
          onConfirmAi={() => confirmAi("collaboration_log")}
          err={err}
          warn={warn}
          disabled={dis}
        />
      ) : null}

      {/* ----- Narrative + plan ----- */}
      {shows("child_performance_narrative") && (
        <FormSection id="sec-narrative" title={form.sections.child_performance_narrative.title} caption={form.sections.child_performance_narrative.caption}>
          <FieldShell anchor="field-child_performance_narrative" ai={isAi("child_performance_narrative")} onConfirmAi={() => confirmAi("child_performance_narrative")} error={err("child_performance_narrative")} warning={warn("child_performance_narrative")}>
            <Textarea aria-label="Child's performance / data" rows={7} value={note.child_performance_narrative ?? ""} onChange={(e) => update("child_performance_narrative", e.target.value || null)} maxLength={8000} disabled={dis} />
          </FieldShell>
        </FormSection>
      )}
      {shows("plan_for_next_session") && (
        <FormSection id="sec-plan" title={form.sections.plan_for_next_session.title} caption={form.sections.plan_for_next_session.caption}>
          <FieldShell anchor="field-plan_for_next_session" ai={isAi("plan_for_next_session")} onConfirmAi={() => confirmAi("plan_for_next_session")} error={err("plan_for_next_session")} warning={warn("plan_for_next_session")}>
            <Textarea aria-label="Plan for next session" rows={3} value={note.plan_for_next_session ?? ""} onChange={(e) => update("plan_for_next_session", e.target.value || null)} maxLength={4000} disabled={dis} />
          </FieldShell>
        </FormSection>
      )}

      {bottomSlot}

      {/* ----- Sticky action bar ----- */}
      {!readOnly && (
        <div className="sticky bottom-0 z-30 -mx-4 border-t bg-card/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <SaveIndicator state={saveState} onRetry={() => void save()} />
            <Button size="lg" onClick={runSignCheck} disabled={saveState === "locked"}>
              <PenLine /> Review &amp; sign
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === "saving" || state === "dirty")
    return (
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground" aria-live="polite">
        <Loader2 className="size-4 animate-spin" /> Saving…
      </span>
    );
  if (state === "error")
    return (
      <button type="button" onClick={onRetry} className="flex items-center gap-1.5 text-sm text-draft-fg" aria-live="polite">
        <CloudOff className="size-4" /> Not saved yet. Kept on this device. Retry
      </button>
    );
  if (state === "locked")
    return (
      <span className="flex items-center gap-1.5 text-sm text-destructive" aria-live="polite">
        <AlertTriangle className="size-4" /> This note is locked
      </span>
    );
  if (state === "saved")
    return (
      <span className="flex items-center gap-1.5 text-sm text-signed-fg" aria-live="polite">
        <CheckCircle2 className="size-4" /> Saved
      </span>
    );
  return <span className="text-sm text-muted-foreground">All changes saved</span>;
}
