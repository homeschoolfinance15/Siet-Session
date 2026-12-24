import { z } from "zod";
import { Type, type Schema } from "@google/genai";
import { CHOICE_FIELDS, CHOICE_LIST_IDS, NOTE_SECTION_IDS, standardNoteForm, type ChoiceList, type NoteForm } from "@/lib/schema/note-form";
import { emptySessionNote, sessionNoteSchema, type SessionNote } from "@/lib/schema/sessionNote";

type JsonSchema = {
  type?: string | string[];
  enum?: unknown[];
  anyOf?: JsonSchema[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
  description?: string;
};

const TYPE_MAP: Record<string, Type> = {
  string: Type.STRING,
  number: Type.NUMBER,
  integer: Type.INTEGER,
  boolean: Type.BOOLEAN,
  array: Type.ARRAY,
  object: Type.OBJECT,
};

/**
 * Converts the JSON Schema that Zod emits into Gemini's OpenAPI-style `Schema`
 * (nullable instead of anyOf-null, uppercase types, propertyOrdering).
 */
export function jsonSchemaToGemini(js: JsonSchema): Schema {
  if (js.anyOf) {
    const nonNull = js.anyOf.filter((s) => s.type !== "null");
    const hasNull = nonNull.length !== js.anyOf.length;
    if (nonNull.length !== 1) throw new Error("Unsupported anyOf in schema");
    const inner = jsonSchemaToGemini(nonNull[0]!);
    return hasNull ? { ...inner, nullable: true } : inner;
  }
  const t = Array.isArray(js.type) ? js.type.find((x) => x !== "null") : js.type;
  if (!t || !TYPE_MAP[t]) throw new Error(`Unsupported schema type: ${String(js.type)}`);
  const out: Schema = { type: TYPE_MAP[t] };
  if (Array.isArray(js.type) && js.type.includes("null")) out.nullable = true;
  if (js.description) out.description = js.description;
  if (js.enum) out.enum = js.enum.map(String);
  if (typeof js.minimum === "number") out.minimum = js.minimum;
  if (typeof js.maximum === "number") out.maximum = js.maximum;
  if (js.pattern === "^\\d{4}-\\d{2}-\\d{2}$") out.description = [out.description, "Date as YYYY-MM-DD"].filter(Boolean).join(". ");
  if (t === "array" && js.items) {
    out.items = jsonSchemaToGemini(js.items);
    if (typeof js.minItems === "number") out.minItems = String(js.minItems);
  }
  if (t === "object" && js.properties) {
    out.properties = {};
    for (const [k, v] of Object.entries(js.properties)) out.properties[k] = jsonSchemaToGemini(v);
    out.required = js.required ?? Object.keys(js.properties);
    out.propertyOrdering = Object.keys(js.properties);
  }
  return out;
}

const visibleValues = (form: NoteForm, list: ChoiceList) => form.choices[list].filter((c) => !c.hidden).map((c) => c.value);

/**
 * Gemini responseSchema generated from the Zod session-note schema (single source of truth), with the
 * organization's own choices. Hidden sections are left out, so the AI never fills them.
 */
export function sessionNoteResponseSchema(form: NoteForm = standardNoteForm()): Schema {
  const js = z.toJSONSchema(sessionNoteSchema.omit({ collaboration: true }), { target: "draft-2020-12" }) as JsonSchema;
  const schema = jsonSchemaToGemini(js);
  // The paper form expects at least one goal per note.
  schema.properties!.goals_addressed!.minItems = "1";

  for (const list of CHOICE_LIST_IDS) {
    let at = schema;
    for (const key of CHOICE_FIELDS[list].split(".")) at = key === "*" ? at.items! : at.properties![key]!;
    (at.type === Type.ARRAY ? at.items! : at).enum = visibleValues(form, list);
  }
  const drop = (s: Schema, key: string) => {
    delete s.properties![key];
    s.required = s.required?.filter((k) => k !== key);
    s.propertyOrdering = s.propertyOrdering?.filter((k) => k !== key);
  };
  for (const id of NOTE_SECTION_IDS) {
    if (!form.sections[id].hidden) continue;
    if (id === "progress") {
      drop(schema, "progress_after_break");
      drop(schema.properties!.goals_addressed!.items!, "progress");
    } else drop(schema, id);
  }
  return schema;
}

/** Puts back, empty, the fields the AI isn't asked for because their section is hidden. */
export function completeAiNote(json: unknown, form: NoteForm): unknown {
  if (!json || typeof json !== "object" || Array.isArray(json)) return json;
  const out: Record<string, unknown> = { ...json };
  const empty = emptySessionNote();
  for (const id of NOTE_SECTION_IDS) {
    if (!form.sections[id].hidden) continue;
    if (id === "progress") {
      out.progress_after_break = null;
      if (Array.isArray(out.goals_addressed)) out.goals_addressed = out.goals_addressed.map((g) => (g && typeof g === "object" ? { ...g, progress: null } : g));
    } else out[id] = (empty as Record<string, unknown>)[id];
  }
  return out;
}

/** Removes choices the organization doesn't offer. Returns the note and what was removed, as messages for a retry. */
export function dropUnknownChoices(note: SessionNote, form: NoteForm): { note: SessionNote; issues: string[] } {
  const out = structuredClone(note);
  const issues: string[] = [];
  for (const list of CHOICE_LIST_IDS) {
    const allowed = visibleValues(form, list);
    const visit = (at: Record<string, unknown>, keys: string[], path: string) => {
      const [key, ...rest] = keys as [string, ...string[]];
      const here = path ? `${path}.${key}` : key;
      const value = at[key];
      if (rest[0] === "*") {
        (value as Record<string, unknown>[]).forEach((item, i) => visit(item, rest.slice(1), `${here}.${i}`));
      } else if (rest.length) visit(value as Record<string, unknown>, rest, here);
      else {
        const bad = (Array.isArray(value) ? value : value == null ? [] : [value]).filter((v) => !allowed.includes(v as string));
        if (!bad.length) return;
        issues.push(`- ${here}: ${bad.map((v) => JSON.stringify(v)).join(", ")} not allowed. Use only: ${allowed.join(", ")}`);
        at[key] = Array.isArray(value) ? value.filter((v) => allowed.includes(v)) : null;
      }
    };
    visit(out as unknown as Record<string, unknown>, CHOICE_FIELDS[list].split("."), "");
  }
  return { note: out, issues };
}
