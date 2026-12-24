"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, Loader2, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveNoteFormAction } from "@/lib/actions/note-form";
import {
  CHOICE_LISTS,
  NOTE_SECTIONS,
  NOTE_SECTION_IDS,
  REQUIRED_SECTION,
  SIGNING_RULES,
  SIGNING_RULE_IDS,
  type ChoiceList,
  type NoteChoice,
  type NoteForm,
  type NoteSectionId,
  type RuleLevel,
} from "@/lib/schema/note-form";

const LEVELS: { value: RuleLevel; label: string }[] = [
  { value: "REQUIRED", label: "Required to sign" },
  { value: "REMINDER", label: "Reminder only" },
  { value: "OFF", label: "Optional" },
];

export function NoteFormEditor({ initial, staffTerm }: { initial: NoteForm; staffTerm: string }) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, start] = useTransition();
  const dirty = form !== saved && JSON.stringify(form) !== JSON.stringify(saved);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = (value: NoteForm | null) =>
    start(async () => {
      const r = await saveNoteFormAction(value);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setForm(r.form);
      setSaved(r.form);
      toast.success(value ? "Session note saved." : "Back to the standard session note.");
      router.refresh();
    });

  const setSection = (id: NoteSectionId, patch: Partial<NoteForm["sections"][NoteSectionId]>) =>
    setForm((f) => ({ ...f, sections: { ...f.sections, [id]: { ...f.sections[id], ...patch } } }));
  const setChoices = (id: ChoiceList, list: NoteChoice[]) => setForm((f) => ({ ...f, choices: { ...f.choices, [id]: list } }));
  const rules = SIGNING_RULE_IDS.filter((id) => {
    const section = SIGNING_RULES[id].section;
    return !section || !form.sections[section].hidden;
  });

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Wording</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="note-title" label="Title" hint="Printed after your organization's name.">
            <Input id="note-title" value={form.title} placeholder={`${staffTerm} Session Note`} maxLength={60} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <Field id="note-subtitle" label="Line under the title" hint="Printed after your address.">
            <Input id="note-subtitle" value={form.subtitle} maxLength={80} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} />
          </Field>
          <Field id="note-certification" label="What the teacher certifies when signing" required hint="Shown next to the checkbox when signing, and printed under the signature.">
            <Textarea id="note-certification" rows={3} value={form.certification} maxLength={300} onChange={(e) => setForm({ ...form, certification: e.target.value })} />
          </Field>
          <Field id="note-footer" label="Reminder under the signature" hint="Printed after the certification. Leave blank for none.">
            <Textarea id="note-footer" rows={3} value={form.footer} maxLength={400} onChange={(e) => setForm({ ...form, footer: e.target.value })} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Before a teacher can sign</CardTitle>
          <CardDescription>
            Times, session type, group size and make-up details are always checked. A reminder asks the teacher to confirm, and they can still sign.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
            {rules.map((id) => (
              <li key={id} className="flex items-center justify-between gap-3">
                <label htmlFor={`rule-${id}`} className="text-sm">
                  {SIGNING_RULES[id].name}
                </label>
                <NativeSelect id={`rule-${id}`} className="w-44 shrink-0" value={form.rules[id]} onChange={(e) => setForm({ ...form, rules: { ...form.rules, [id]: e.target.value as RuleLevel } })}>
                  {LEVELS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </NativeSelect>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-lg font-semibold">Sections and choices</h2>
        <p className="text-sm text-muted-foreground">Open a section to rename it, hide it, or change its choices.</p>
      </div>
      {NOTE_SECTION_IDS.map((id) => (
        <SectionCard key={id} id={id} form={form} onSection={(patch) => setSection(id, patch)} onChoices={setChoices} />
      ))}

      <div className="sticky bottom-0 z-30 -mx-4 border-t bg-card/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={pending || !dirty} onClick={() => save(form)}>
            {pending && <Loader2 className="animate-spin" />} Save
          </Button>
          {dirty ? (
            <span className="text-sm text-muted-foreground">Save to see the changes in the preview.</span>
          ) : (
            <Button asChild variant="outline">
              <a href="/api/admin/note-preview" target="_blank" rel="noreferrer">
                <Eye /> Preview
              </a>
            </Button>
          )}
          <Button
            variant="ghost"
            className="ml-auto"
            disabled={pending}
            onClick={() => confirm("Go back to the standard session note? Your own wording, choices and signing rules will be removed.") && save(null)}
          >
            Use the standard note
          </Button>
        </div>
      </div>
    </div>
  );
}

function SectionCard({
  id,
  form,
  onSection,
  onChoices,
}: {
  id: NoteSectionId;
  form: NoteForm;
  onSection: (patch: Partial<NoteForm["sections"][NoteSectionId]>) => void;
  onChoices: (list: ChoiceList, choices: NoteChoice[]) => void;
}) {
  const section = form.sections[id];
  const lists: readonly ChoiceList[] = NOTE_SECTIONS[id].lists;
  return (
    <details className="group rounded-xl border bg-card shadow-sm">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        <span className={section.hidden ? "text-muted-foreground" : undefined}>{section.title || "Untitled section"}</span>
        {section.hidden && <Badge variant="muted">Hidden</Badge>}
      </summary>
      <div className="flex flex-col gap-5 border-t p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-title`} label="Section name" required>
            <Input id={`${id}-title`} value={section.title} maxLength={40} onChange={(e) => onSection({ title: e.target.value })} />
          </Field>
          <Field id={`${id}-caption`} label="Short instructions">
            <Input id={`${id}-caption`} value={section.caption} maxLength={120} onChange={(e) => onSection({ caption: e.target.value })} />
          </Field>
        </div>
        {id === REQUIRED_SECTION ? (
          <p className="text-sm text-muted-foreground">This section is always shown, because the rest of the note refers to the goal.</p>
        ) : (
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-5 accent-[var(--primary)]" checked={!section.hidden} onChange={(e) => onSection({ hidden: !e.target.checked })} />
            <span>
              Show this section
              <span className="block text-muted-foreground">A draft that already has answers in it keeps showing it.</span>
            </span>
          </label>
        )}
        {!section.hidden && lists.map((list) => <ChoiceEditor key={list} list={list} choices={form.choices[list]} onChange={(c) => onChoices(list, c)} />)}
      </div>
    </details>
  );
}

const isStandard = (list: ChoiceList, value: string) => value in CHOICE_LISTS[list].labels;

function ChoiceEditor({ list, choices, onChange }: { list: ChoiceList; choices: NoteChoice[]; onChange: (c: NoteChoice[]) => void }) {
  const [adding, setAdding] = useState("");
  const { name } = CHOICE_LISTS[list];
  const patch = (value: string, p: Partial<NoteChoice>) => onChange(choices.map((c) => (c.value === value ? { ...c, ...p } : c)));
  const move = (i: number, by: number) => {
    const next = [...choices];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(next);
  };
  const add = () => {
    const label = adding.trim();
    if (!label) return;
    if (choices.some((c) => !c.hidden && c.label.toLowerCase() === label.toLowerCase())) {
      toast.error(`“${label}” is already on the list.`);
      return;
    }
    const removed = choices.find((c) => c.hidden && c.label.toLowerCase() === label.toLowerCase());
    if (removed) patch(removed.value, { hidden: false });
    else {
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30);
      const value = `custom_${slug}_${Math.random().toString(36).slice(2, 8)}`;
      const at = choices.findIndex((c) => c.value === "other");
      onChange(at < 0 ? [...choices, { value, label, hidden: false }] : [...choices.slice(0, at), { value, label, hidden: false }, ...choices.slice(at)]);
    }
    setAdding("");
  };
  // An organization's own removed choices stay stored for old drafts, but needn't be listed.
  const listed = choices.map((c, i) => ({ c, i })).filter(({ c }) => !c.hidden || isStandard(list, c.value));
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{name}</legend>
      <ul className="flex flex-col gap-1.5">
        {listed.map(({ c, i }, n) => {
          const fixed = c.value === "other";
          const prev = listed[n - 1];
          const next = listed[n + 1];
          return (
            <li key={c.value} className="flex items-center gap-1">
              <Input
                aria-label={`${name}, choice ${n + 1}`}
                value={c.label}
                maxLength={40}
                disabled={c.hidden}
                className={c.hidden ? "line-through" : undefined}
                onChange={(e) => patch(c.value, { label: e.target.value })}
              />
              <Button type="button" variant="ghost" size="icon" aria-label={`Move ${c.label} up`} disabled={fixed || !prev} onClick={() => prev && move(i, prev.i - i)}>
                <ArrowUp />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`Move ${c.label} down`} disabled={fixed || !next || next.c.value === "other"} onClick={() => next && move(i, next.i - i)}>
                <ArrowDown />
              </Button>
              {isStandard(list, c.value) ? (
                <Button type="button" variant="ghost" size="icon" aria-label={c.hidden ? `Show ${c.label}` : `Hide ${c.label}`} onClick={() => patch(c.value, { hidden: !c.hidden })}>
                  {c.hidden ? <EyeOff /> : <Eye />}
                </Button>
              ) : (
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${c.label}`} onClick={() => patch(c.value, { hidden: true })}>
                  <Trash2 />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2">
        <Input
          aria-label={`Add to ${name}`}
          placeholder="Add a choice"
          value={adding}
          maxLength={40}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="outline" disabled={!adding.trim()} onClick={add}>
          <Plus /> Add
        </Button>
      </div>
    </fieldset>
  );
}
