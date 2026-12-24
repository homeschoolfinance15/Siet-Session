import { describe, expect, it } from "vitest";
import { Type, type Schema } from "@google/genai";
import { sessionNoteResponseSchema } from "@/lib/ai/responseSchema";
import { noteLeafPaths } from "@/lib/schema/paths";
import { COLLAB_LOG_WITH, emptySessionNote, GOAL_AREAS, RELATED_PROVIDERS, STRATEGIES } from "@/lib/schema/sessionNote";

function leafPaths(s: Schema, prefix = ""): string[] {
  if (s.type === Type.OBJECT && s.properties) {
    return Object.entries(s.properties).flatMap(([k, v]) => leafPaths(v, prefix ? `${prefix}.${k}` : k));
  }
  if (s.type === Type.ARRAY && s.items?.type === Type.OBJECT) return leafPaths(s.items, `${prefix}.0`);
  return [prefix];
}
const find = (s: Schema, path: string): Schema => path.split(".").reduce<Schema>((acc, k) => (k === "0" ? acc.items! : acc.properties![k]!), s);

describe("Gemini responseSchema", () => {
  const schema = sessionNoteResponseSchema();

  it("covers exactly the same fields as the Zod schema", () => {
    const note = emptySessionNote();
    note.goals_addressed = [{ child_goal_id: null, goal_text: "", progress: null }];
    // noteLeafPaths lists UI fields; child_goal_id is a hidden link the AI also fills.
    const zodLeaves = [...noteLeafPaths(note).filter((p) => !p.startsWith("ai_meta")), "goals_addressed.0.child_goal_id"].filter((p) => p !== "collaboration_log");
    const gemLeaves = leafPaths(schema).filter((p) => !p.startsWith("ai_meta") && !p.startsWith("collaboration_log."));
    expect(gemLeaves.sort()).toEqual(zodLeaves.sort());
  });

  it("asks for the collaboration log and not for the section it replaced", () => {
    const entry = find(schema, "collaboration_log").items!;
    expect(entry.properties!.with!.enum).toEqual([...COLLAB_LOG_WITH]);
    expect(entry.properties!.provider_type).toMatchObject({ enum: [...RELATED_PROVIDERS], nullable: true });
    expect(entry.properties!.goals!.items!.required).toEqual(["child_goal_id", "goal_text"]);
    expect(schema.properties!.collaboration).toBeUndefined();
  });

  it("carries the same enum options as the paper form", () => {
    expect(find(schema, "strategies_used.selected").items?.enum).toEqual([...STRATEGIES]);
    expect(find(schema, "goal_areas.selected").items?.enum).toEqual([...GOAL_AREAS]);
  });

  it("marks nullable fields as nullable and requires every property", () => {
    expect(find(schema, "session_type").nullable).toBe(true);
    expect(find(schema, "child_performance_narrative").nullable).toBe(true);
    expect(schema.required?.sort()).toEqual(Object.keys(schema.properties!).sort());
  });
});
