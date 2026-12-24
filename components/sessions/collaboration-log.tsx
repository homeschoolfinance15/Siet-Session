"use client";

import * as React from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { FieldShell, FormSection } from "@/components/form/controls";
import {
  COLLAB_LOG_MAX,
  emptyCollabEntry,
  type CollabEntry,
  type CollabGoal,
  type SessionNote,
} from "@/lib/schema/sessionNote";
import {
  COLLAB_TOPIC_LABELS,
  COLLAB_WITH_LABELS,
  SECTION_LABELS,
} from "@/lib/schema/labels";
import { shownChoices } from "@/lib/schema/note-form";
import { useNoteForm } from "@/components/note-form-provider";

const sameGoal = (a: CollabGoal, b: CollabGoal) =>
  (a.child_goal_id != null && a.child_goal_id === b.child_goal_id) || a.goal_text.trim() === b.goal_text.trim();

/** The child's IEP goals, plus any goal the teacher typed into this note. */
export function collabGoalOptions(childGoals: { id: string; text: string }[], note: SessionNote): CollabGoal[] {
  const options: CollabGoal[] = childGoals.map((g) => ({ child_goal_id: g.id, goal_text: g.text }));
  for (const g of note.goals_addressed) {
    const typed = { child_goal_id: null, goal_text: g.goal_text.trim() };
    if (typed.goal_text && !options.some((o) => sameGoal(o, typed))) options.push(typed);
  }
  return options;
}

export function CollaborationLogSection({
  entries,
  onChange,
  goalOptions,
  ai,
  onConfirmAi,
  err,
  warn,
  disabled,
}: {
  entries: CollabEntry[];
  onChange: (path: string, value: unknown) => void;
  goalOptions: CollabGoal[];
  ai: boolean;
  onConfirmAi: () => void;
  err: (path: string) => string | undefined;
  warn: (path: string) => string | undefined;
  disabled: boolean;
}) {
  const { title, caption } = useNoteForm().sections.collaboration_log;
  return (
    <FormSection id="sec-collab" title={title} caption={caption}>
      <FieldShell anchor="field-collaboration_log" ai={ai} onConfirmAi={onConfirmAi} error={err("collaboration_log")} warning={warn("collaboration_log")} className="gap-4">
        {entries.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {disabled ? "No entries for this session." : "Did you talk with anyone about this child? Add an entry for each conversation."}
          </p>
        )}
        {entries.map((e, i) => (
          <Entry
            key={i}
            index={i}
            count={entries.length}
            entry={e}
            goalOptions={goalOptions}
            onChange={onChange}
            onRemove={() => onChange("collaboration_log", entries.filter((_, j) => j !== i))}
            err={err}
            warn={warn}
            disabled={disabled}
          />
        ))}
        {!disabled && entries.length < COLLAB_LOG_MAX && (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => onChange("collaboration_log", [...entries, emptyCollabEntry()])}>
            <Plus /> {entries.length ? "Add another collaboration" : "Add collaboration"}
          </Button>
        )}
      </FieldShell>
    </FormSection>
  );
}

function Entry({
  index,
  count,
  entry,
  goalOptions,
  onChange,
  onRemove,
  err,
  warn,
  disabled,
}: {
  index: number;
  count: number;
  entry: CollabEntry;
  goalOptions: CollabGoal[];
  onChange: (path: string, value: unknown) => void;
  onRemove: () => void;
  err: (path: string) => string | undefined;
  warn: (path: string) => string | undefined;
  disabled: boolean;
}) {
  const form = useNoteForm();
  const path = `collaboration_log.${index}`;
  const anchor = `field-collaboration_log-${index}`;
  const id = `collab_${index}`;
  const remaining = goalOptions.filter((o) => !entry.goals.some((g) => sameGoal(g, o)));
  return (
    <div role="group" aria-label={`Collaboration ${index + 1}`} className="flex flex-col gap-5 rounded-lg border bg-card p-4">
      {(count > 1 || !disabled) && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">Collaboration {count > 1 ? `#${index + 1}` : ""}</p>
          {!disabled && (
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={onRemove}>
              <Trash2 /> Remove
            </Button>
          )}
        </div>
      )}
      <FieldShell anchor={`${anchor}-with`} label="Who did you communicate with?" labelFor={`${id}_with`} error={err(`${path}.with`)}>
        <NativeSelect
          id={`${id}_with`}
          value={entry.with ?? ""}
          disabled={disabled}
          onChange={(e) => {
            const who = e.target.value || null;
            onChange(path, { ...entry, with: who, provider_type: who === "related_provider" ? entry.provider_type : null });
          }}
        >
          <option value="">Choose…</option>
          {shownChoices(form, "collab_with", [entry.with]).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      </FieldShell>
      {entry.with === "related_provider" && (
        <FieldShell anchor={`${anchor}-provider_type`} label="Which related services provider?" labelFor={`${id}_provider`} error={err(`${path}.provider_type`)}>
          <NativeSelect id={`${id}_provider`} value={entry.provider_type ?? ""} disabled={disabled} onChange={(e) => onChange(`${path}.provider_type`, e.target.value || null)}>
            <option value="">Choose…</option>
            {shownChoices(form, "related_providers", [entry.provider_type]).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </FieldShell>
      )}
      <FieldShell
        anchor={`${anchor}-goals`}
        label="Which goals did you discuss?"
        caption={disabled ? undefined : "choose one or more"}
        labelFor={!disabled && remaining.length ? `${id}_goals` : undefined}
        error={err(`${path}.goals`)}
        warning={warn(`${path}.goals`)}
      >
        {entry.goals.length > 0 && (
          <ul className="flex flex-col gap-2">
            {entry.goals.map((g, j) => (
              <li key={j} className="flex items-start justify-between gap-2 rounded-md border bg-secondary/60 py-1 pl-3 pr-1 text-sm">
                <span className="min-w-0 break-words py-2">{g.goal_text}</span>
                {!disabled && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="shrink-0 text-muted-foreground"
                    aria-label={`Remove goal: ${g.goal_text}`}
                    onClick={() => onChange(`${path}.goals`, entry.goals.filter((_, k) => k !== j))}
                  >
                    <X />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!disabled && remaining.length > 0 && (
          <NativeSelect
            id={`${id}_goals`}
            value=""
            onChange={(e) => {
              const goal = remaining[Number(e.target.value)];
              if (e.target.value !== "" && goal) onChange(`${path}.goals`, [...entry.goals, goal]);
            }}
          >
            <option value="">{entry.goals.length ? "Add another goal…" : "Choose a goal…"}</option>
            {remaining.map((o, k) => (
              <option key={o.child_goal_id ?? o.goal_text} value={k}>
                {o.goal_text.length > 90 ? o.goal_text.slice(0, 90) + "…" : o.goal_text}
              </option>
            ))}
          </NativeSelect>
        )}
        {!disabled && goalOptions.length === 0 && (
          <p className="text-xs text-muted-foreground">No goals to choose from yet. Add IEP goals on the child&apos;s page, or enter the goal addressed at the top of this note.</p>
        )}
      </FieldShell>
      <FieldShell anchor={`${anchor}-description`} label="Short description of what you discussed" labelFor={`${id}_description`} error={err(`${path}.description`)}>
        <Textarea
          id={`${id}_description`}
          rows={3}
          value={entry.description ?? ""}
          onChange={(e) => onChange(`${path}.description`, e.target.value || null)}
          maxLength={2000}
          disabled={disabled}
        />
      </FieldShell>
    </div>
  );
}

/** The collaboration section as it was signed, on notes from before the log. Always read-only. */
export function LegacyCollaborationSection({ value }: { value: NonNullable<SessionNote["collaboration"]> }) {
  const rows: [string, string][] = [
    ["Collaboration", value.occurred == null ? "—" : value.occurred ? "Yes" : "No"],
    ["With", value.with.map((w) => COLLAB_WITH_LABELS[w]).join(", ") || "—"],
    ["Topic", value.topics.map((t) => COLLAB_TOPIC_LABELS[t]).join(", ") || "—"],
    ["Name / what was shared", value.details || "—"],
  ];
  return (
    <FormSection id="sec-collab" title={SECTION_LABELS.collaboration.title} caption={SECTION_LABELS.collaboration.caption}>
      <dl className="flex flex-col gap-3 text-sm">
        {rows.map(([label, v]) => (
          <div key={label}>
            <dt className="font-medium">{label}</dt>
            <dd className="whitespace-pre-wrap break-words text-muted-foreground">{v}</dd>
          </div>
        ))}
      </dl>
    </FormSection>
  );
}
