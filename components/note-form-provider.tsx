"use client";
import { createContext, useContext } from "react";
import { standardNoteForm, type NoteForm } from "@/lib/schema/note-form";

const NoteFormContext = createContext<NoteForm>(standardNoteForm());

/** The session note form to show: the organization's current one, or the one a signed note was signed with. */
export function NoteFormProvider({ form, children }: { form: NoteForm; children: React.ReactNode }) {
  return <NoteFormContext value={form}>{children}</NoteFormContext>;
}

export const useNoteForm = () => useContext(NoteFormContext);
