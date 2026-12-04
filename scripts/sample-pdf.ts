/**
 * Renders sample SEIT notes to ./.data/sample-*.pdf so the layout can be checked by eye.
 * Usage: npx tsx scripts/sample-pdf.ts
 */
import { promises as fs } from "node:fs";
import { renderSessionNotePdf } from "../lib/pdf/sessionNotePdf";
import { sampleNote, samplePdfInput } from "../lib/pdf/sample";

async function main() {
  await fs.mkdir(".data", { recursive: true });
  const filled = await renderSessionNotePdf(samplePdfInput(sampleNote()));
  await fs.writeFile(".data/sample-filled.pdf", filled);
  const long = sampleNote();
  long.child_performance_narrative = Array.from({ length: 14 }, () => long.child_performance_narrative).join(" ");
  long.plan_for_next_session = Array.from({ length: 5 }, () => long.plan_for_next_session).join(" ");
  await fs.writeFile(".data/sample-long.pdf", await renderSessionNotePdf(samplePdfInput(long)));
  console.log("wrote .data/sample-filled.pdf and .data/sample-long.pdf");
}
main();
