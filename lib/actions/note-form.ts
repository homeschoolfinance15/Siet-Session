"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getOrg } from "@/lib/org";
import { requireAdmin } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import {
  CHOICE_LISTS,
  CHOICE_LIST_IDS,
  MAX_CHOICES,
  packNoteForm,
  resolveNoteForm,
  storedNoteFormSchema,
  type NoteForm,
} from "@/lib/schema/note-form";

/** Saves the whole session note form. `null` goes back to the standard one. */
export async function saveNoteFormAction(input: NoteForm | null): Promise<{ ok: true; form: NoteForm } | { ok: false; error: string }> {
  const admin = await requireAdmin();
  const org = await getOrg();
  const parsed = storedNoteFormSchema.safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the wording and try again." };
  const form = resolveNoteForm(parsed.data, org.staffTerm);

  for (const id of CHOICE_LIST_IDS) {
    const name = CHOICE_LISTS[id].name;
    const visible = form.choices[id].filter((c) => !c.hidden);
    if (!visible.length) return { ok: false, error: `Keep at least one choice under “${name}”. To leave it out, hide the whole section.` };
    if (visible.length > MAX_CHOICES) return { ok: false, error: `“${name}” can have up to ${MAX_CHOICES} choices.` };
    const labels = visible.map((c) => c.label.toLowerCase());
    const twice = visible.find((c, i) => labels.indexOf(c.label.toLowerCase()) !== i);
    if (twice) return { ok: false, error: `“${twice.label}” is listed twice under “${name}”.` };
    if (new Set(form.choices[id].map((c) => c.value)).size !== form.choices[id].length) return { ok: false, error: "Reload the page and try again." };
    // Drafts and goals may still use a choice that was removed, so its name is kept.
    for (const old of org.noteForm.choices[id]) {
      if (!form.choices[id].some((c) => c.value === old.value)) form.choices[id].push({ ...old, hidden: true });
    }
  }

  const packed = packNoteForm(form, org.staffTerm);
  await db.appSettings.update({ where: { id: "singleton" }, data: { noteForm: packed as Prisma.InputJsonValue } });
  await audit({ actorId: admin.id, action: "settings.update", targetType: "AppSettings", targetId: "singleton", metadata: { field: "noteForm", noteForm: packed } });
  revalidatePath("/", "layout");
  return { ok: true, form: resolveNoteForm(packed, org.staffTerm) };
}
