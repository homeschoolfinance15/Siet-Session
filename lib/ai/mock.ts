import { emptySessionNote, type SessionNote } from "@/lib/schema/sessionNote";
import type { ParseContext } from "./prompts";

/**
 * Deterministic stand-in for Gemini, for automated tests and local development without an API key.
 * Enabled with GEMINI_MOCK=1 and never in a Vercel production deployment.
 */
export function mockEnabled(): boolean {
  return process.env.GEMINI_MOCK === "1" && process.env.VERCEL_ENV !== "production";
}

const has = (t: string, ...words: string[]) => words.some((w) => t.includes(w));

export function mockParse(ctx: ParseContext, description: string): SessionNote {
  const t = description.toLowerCase();
  const n = emptySessionNote();
  const missing: string[] = [];
  n.session_type = has(t, "indirect") ? "indirect" : "direct";
  if (has(t, "group of", "small group")) {
    n.format.type = "group";
    const m = /group of (\d+)/.exec(t);
    n.format.group_size = m ? Number(m[1]) : null;
    if (!m) missing.push("format.group_size");
  } else if (has(t, "one on one", "1:1", "individual")) n.format.type = "individual";
  else missing.push("format.type");

  const goal = ctx.goals.find((g) => g.text.split(/\W+/).filter((w) => w.length > 4).some((w) => t.includes(w.toLowerCase())));
  n.goals_addressed = [{ child_goal_id: goal?.id ?? null, goal_text: goal?.text ?? "", progress: null }];
  if (goal) n.goal_areas.selected = [goal.area as SessionNote["goal_areas"]["selected"][number]];
  if (has(t, "emerging")) n.goals_addressed[0]!.progress = "emerging";
  else if (has(t, "mastered")) n.goals_addressed[0]!.progress = "mastered";
  else missing.push("goals_addressed.0.progress");

  if (has(t, "table")) n.activity_setting.selected.push("table_work");
  if (has(t, "circle")) n.activity_setting.selected.push("circle_whole_group");
  if (has(t, "snack")) n.activity_setting.selected.push("snack_meal");
  if (has(t, "book", "read")) n.activity_setting.selected.push("read_aloud_book");
  if (has(t, "model")) n.strategies_used.selected.push("modeling");
  if (has(t, "first then", "first-then")) n.strategies_used.selected.push("first_then");
  if (has(t, "praise", "high five")) n.strategies_used.selected.push("praise_reinforcement");
  if (has(t, "verbal prompt", "verbal cue")) n.support_given.types.push("verbal");
  if (has(t, "hand over hand", "hand-over-hand")) n.support_given.types.push("tactile_hand_over_hand");
  if (has(t, "minimal")) n.support_given.degree = "minimal";
  else if (has(t, "moderate")) n.support_given.degree = "moderate";
  else missing.push("support_given.degree");
  const m = /(\d+)\s*(?:out of|of)\s*(\d+)/.exec(t);
  if (m) {
    n.child_outcome.successes = Number(m[1]);
    n.child_outcome.opportunities = Number(m[2]);
  } else missing.push("child_outcome");
  if (has(t, "engaged")) n.child_response_engagement.selected.push("engaged_with_support");
  if (has(t, "no behavior", "no concerns")) n.behavior.selected.push("no_concerns");
  else missing.push("behavior.selected");
  if (has(t, "told her teacher", "spoke with", "talked to")) {
    n.collaboration.occurred = true;
    n.collaboration.with = ["teacher"];
  } else missing.push("collaboration.occurred");

  const sentences = description.replace(/\b(um+|uh+|so yeah)\b,?\s*/gi, "").trim();
  const planIdx = sentences.toLowerCase().indexOf("next time");
  n.child_performance_narrative = (planIdx > 0 ? sentences.slice(0, planIdx) : sentences).trim() || null;
  n.plan_for_next_session = planIdx > 0 ? sentences.slice(planIdx).trim() : null;
  if (!n.plan_for_next_session) missing.push("plan_for_next_session");
  n.ai_meta = { missing_fields: missing, notes_for_reviewer: ["(Test mode) This form was filled by the built-in mock AI, not Gemini."] };
  return n;
}

export function mockTranscribe(audio: Buffer): string {
  return `(Test mode transcript of a ${Math.round(audio.length / 1024)} KB recording) We did table work with a group of 3. I modeled taking turns and she took 3 out of 5 turns with a verbal prompt. Next time I will bring the turn-taking cards.`;
}
