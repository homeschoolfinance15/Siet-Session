"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/auth/submit-button";
import { addGoalAction, updateGoalAction } from "@/lib/actions/children";
import { choiceLabel, shownChoices } from "@/lib/schema/note-form";
import { useNoteForm } from "@/components/note-form-provider";
import { cn } from "@/lib/utils";

type Goal = { id: string; area: string; text: string; active: boolean };

/** `current` keeps a goal's own area in the list, even if Settings no longer offers it. */
function AreaSelect({ current, ...props }: React.ComponentProps<typeof NativeSelect> & { current?: string }) {
  const form = useNoteForm();
  return (
    <NativeSelect {...props}>
      <option value="">Choose goal area…</option>
      {shownChoices(form, "goal_areas", [current ?? null]).map((a) => (
        <option key={a.value} value={a.value}>
          {a.label}
        </option>
      ))}
    </NativeSelect>
  );
}

function GoalRow({ goal, canEdit }: { goal: Goal; canEdit: boolean }) {
  const form = useNoteForm();
  const [editing, setEditing] = useState(false);
  const [area, setArea] = useState<string>(goal.area);
  const [text, setText] = useState(goal.text);
  const [pending, start] = useTransition();

  const save = (data: { area?: string; text?: string; active?: boolean }) =>
    start(async () => {
      const r = await updateGoalAction(goal.id, data);
      if (r.ok) {
        setEditing(false);
        toast.success("Goal updated");
      } else toast.error(r.error ?? "Failed");
    });

  if (editing) {
    return (
      <li className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3">
        <AreaSelect current={goal.area} value={area} onChange={(e) => setArea(e.target.value)} aria-label="Goal area" />
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label="Goal text" />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => save({ area, text })} disabled={pending}>
            Save
          </Button>
        </div>
      </li>
    );
  }
  return (
    <li className={cn("flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-start", !goal.active && "opacity-60")}>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{choiceLabel(form, "goal_areas", goal.area)}</Badge>
          {!goal.active && <Badge variant="muted">Inactive</Badge>}
        </div>
        <p className="whitespace-pre-wrap text-sm">{goal.text}</p>
      </div>
      {canEdit && (
        <div className="flex shrink-0 gap-1">
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)} aria-label="Edit goal">
            <Pencil /> Edit
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => save({ active: !goal.active })}>
            {goal.active ? "Deactivate" : "Reactivate"}
          </Button>
        </div>
      )}
    </li>
  );
}

export function GoalsManager({ childId, goals, canEdit }: { childId: string; goals: Goal[]; canEdit: boolean }) {
  const [state, action] = useActionState(addGoalAction.bind(null, childId), {});
  const [adding, setAdding] = useState(goals.length === 0);
  const formRef = useRef<HTMLFormElement>(null);
  const [showInactive, setShowInactive] = useState(false);
  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      toast.success("Goal added");
    }
  }, [state]);
  const visible = goals.filter((g) => g.active || showInactive);
  const inactiveCount = goals.filter((g) => !g.active).length;

  return (
    <div className="flex flex-col gap-3">
      {visible.length === 0 && !adding && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Target className="size-4" /> No IEP goals yet.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {visible.map((g) => (
          <GoalRow key={g.id + g.text + g.area + g.active} goal={g} canEdit={canEdit} />
        ))}
      </ul>
      {inactiveCount > 0 && (
        <button type="button" className="w-fit text-sm text-primary hover:underline" onClick={() => setShowInactive((s) => !s)}>
          {showInactive ? "Hide" : "Show"} {inactiveCount} inactive goal{inactiveCount > 1 ? "s" : ""}
        </button>
      )}
      {canEdit &&
        (adding ? (
          <form ref={formRef} action={action} className="flex flex-col gap-3 rounded-lg border border-dashed p-3">
            <Field id="goal-area" label="Goal area" error={state.fieldErrors?.area}>
              <AreaSelect id="goal-area" name="area" defaultValue={state.values?.area ?? ""} />
            </Field>
            <Field id="goal-text" label="IEP goal / objective" error={state.fieldErrors?.text}>
              <Textarea id="goal-text" name="text" rows={3} defaultValue={state.values?.text} placeholder="e.g. Child will request preferred items using 2–3 word phrases in 4 of 5 opportunities." />
            </Field>
            <div className="flex justify-end gap-2">
              {goals.length > 0 && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
                  Done
                </Button>
              )}
              <SubmitButton size="sm" pendingText="Adding…">
                <Plus /> Add goal
              </SubmitButton>
            </div>
          </form>
        ) : (
          <Button variant="outline" className="w-fit" onClick={() => setAdding(true)}>
            <Plus /> Add IEP goal
          </Button>
        ))}
    </div>
  );
}
