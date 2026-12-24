import { z } from "zod";
import { Type, type Schema } from "@google/genai";
import { sessionNoteSchema } from "@/lib/schema/sessionNote";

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

let cached: Schema | null = null;

/** Gemini responseSchema generated from the Zod session-note schema (single source of truth). */
export function sessionNoteResponseSchema(): Schema {
  if (!cached) {
    const js = z.toJSONSchema(sessionNoteSchema.omit({ collaboration: true }), { target: "draft-2020-12" }) as JsonSchema;
    cached = jsonSchemaToGemini(js);
    // The paper form expects at least one goal per note.
    const ga = cached.properties!.goals_addressed!;
    ga.minItems = "1";
  }
  return cached;
}
