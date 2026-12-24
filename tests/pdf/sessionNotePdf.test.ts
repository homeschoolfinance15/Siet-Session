import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderSessionNotePdf } from "@/lib/pdf/sessionNotePdf";
import { sampleNote, samplePdfInput } from "@/lib/pdf/sample";
import { standardNoteForm } from "@/lib/schema/note-form";
import { emptySessionNote } from "@/lib/schema/sessionNote";

/**
 * PDF snapshot: the text layer (with positions rounded to whole points) must stay stable.
 * Binary output differs run-to-run (font subset tags), so we compare what a reader sees.
 * If you change the layout on purpose, review `npm run pdf:sample` and update with `vitest -u`.
 */
async function textLayer(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages: string[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const lines = tc.items
      .filter((it): it is typeof it & { str: string; transform: number[] } => "str" in it && it.str.trim() !== "")
      .map((it) => `${Math.round(it.transform[4]!)},${Math.round(792 - it.transform[5]!)} ${it.str}`);
    pages.push(lines);
  }
  return pages;
}

const signature = {
  png: new Uint8Array(readFileSync(path.join(__dirname, "fixtures/signature.png"))),
  signedName: "Test Teacher",
  certificationNumber: "1234567",
  title: "SEIT",
  signedAt: new Date("2026-11-02T15:30:00Z"),
};

describe("session note PDF", () => {
  it("matches the text-layout snapshot for a filled, signed note", async () => {
    const pdf = await renderSessionNotePdf(samplePdfInput(sampleNote(), { signature }));
    const pages = await textLayer(pdf);
    expect(pages).toHaveLength(1);
    const all = pages.flat().join("\n");
    // Header, every section and the certification footer, in paper-form order.
    const order = [
      "Almond Tree NY Inc. - SEIT Session Note",
      "CHILD NAME",
      "IEP GOAL AREA(S)",
      "ACTIVITY / SETTING",
      "STRATEGIES USED",
      "SUPPORT GIVEN",
      "CHILD'S OUTCOME",
      "PROGRESS TOWARD",
      "BEHAVIOR",
      "COLLABORATION LOG",
      "CHILD'S PERFORMANCE / DATA",
      "PLAN FOR NEXT SESSION",
      "SEIT SIGNATURE",
      "I certify that I provided this session as recorded.",
    ];
    let last = -1;
    for (const s of order) {
      const i = all.indexOf(s);
      expect(i, s).toBeGreaterThan(last);
      last = i;
    }
    expect(all).toContain("Sample Child");
    expect(all).toContain("11/02/2026"); // session date
    expect(all).toContain("1234567 / SEIT");
    expect(all).toContain("☒"); // checked boxes
    expect(pages[0]).toMatchSnapshot();
  });

  it("flows a long narrative onto a second page with a repeated header", async () => {
    const n = sampleNote();
    n.child_performance_narrative = Array.from({ length: 16 }, (_, i) => `Sentence ${i + 1} about how the child did with the activity and the support given.`).join(" ").repeat(3);
    const pages = await textLayer(await renderSessionNotePdf(samplePdfInput(n, { signature })));
    expect(pages.length).toBe(2);
    const p2 = pages[1]!.join("\n");
    expect(p2).toContain("SEIT Session Note (continued)");
    expect(p2).toContain("Sample Child");
    expect(p2).toContain("CHILD'S PERFORMANCE / DATA (continued)");
    expect(p2).toContain("SEIT SIGNATURE");
    expect(p2).toContain("Page 2 of 2");
    // Nothing is lost: the last sentence is on page 2.
    expect(p2).toContain("Sentence 16");
  });

  it("prints the session narrative as the last section, right above the signature", async () => {
    const pages = await textLayer(
      await renderSessionNotePdf(samplePdfInput(sampleNote(), { signature, narrative: "Sample received a direct SEIT session.\n\nNo behavioral concerns were noted." })),
    );
    const all = pages.flat().join("\n");
    const at = (s: string) => all.indexOf(s);
    expect(at("SESSION NARRATIVE")).toBeGreaterThan(at("PLAN FOR NEXT SESSION"));
    expect(at("No behavioral concerns were noted.")).toBeGreaterThan(at("SESSION NARRATIVE"));
    expect(at("SEIT SIGNATURE")).toBeGreaterThan(at("No behavioral concerns were noted."));
    // No narrative, no box.
    const plain = (await textLayer(await renderSessionNotePdf(samplePdfInput(sampleNote(), { signature })))).flat().join("\n");
    expect(plain).not.toContain("SESSION NARRATIVE");
  });

  it("prints one box per collaboration, with the provider type only for related services", async () => {
    const n = sampleNote();
    n.collaboration_log.push({
      with: "related_provider",
      provider_type: "physical_therapist",
      goals: [
        { child_goal_id: null, goal_text: "Will climb stairs." },
        { child_goal_id: null, goal_text: "Will hop." },
      ],
      description: "Agreed on a warm-up.",
    });
    const all = (await textLayer(await renderSessionNotePdf(samplePdfInput(n, { signature })))).flat().join("\n");
    expect(all).toContain("1 of 2");
    expect(all).toContain("2 of 2");
    expect(all.match(/Provider:/g)).toHaveLength(1);
    expect(all).toContain("(1) Will climb stairs. (2) Will hop.");
    expect(all).toContain("Agreed on a warm-up.");

    n.collaboration_log = [{ ...n.collaboration_log[0]!, goals: Array.from({ length: 20 }, (_, i) => ({ child_goal_id: null, goal_text: `Goal${i} ${"word ".repeat(300)}` })) }];
    const pages = await textLayer(await renderSessionNotePdf(samplePdfInput(n, { signature })));
    const baselines = pages.flat().map((l) => Number(/^-?\d+,(-?\d+)/.exec(l)![1]));
    expect(Math.max(...baselines)).toBeLessThan(792);
    expect(pages.flat().join("\n")).toContain("Goal19");

    n.collaboration_log = [];
    const none = (await textLayer(await renderSessionNotePdf(samplePdfInput(n, { signature })))).flat().join("\n");
    expect(none).toContain("No entries for this session.");
  });

  it("marks amendments", async () => {
    const pages = await textLayer(
      await renderSessionNotePdf(samplePdfInput(sampleNote(), { signature, version: 2, amendmentOf: { signedAt: new Date("2026-11-01T15:00:00Z") } })),
    );
    expect(pages[0]!.join("\n")).toMatch(/Amended note \(version 2\) – replaces the note signed 11\/01\/2026/);
  });

  it("prints the organization's own wording, sections and choices", async () => {
    const form = standardNoteForm();
    form.title = "Home Visit Note";
    form.certification = "I confirm this visit took place.";
    form.footer = "";
    form.sections.support_given.title = "HELP GIVEN TO THE CHILD DURING THE VISIT";
    form.sections.behavior.hidden = true;
    form.sections.plan_for_next_session.hidden = true;
    form.choices.activities = [{ value: "custom_kitchen_a1", label: "Kitchen", hidden: false }, ...form.choices.activities.map((c) => ({ ...c, hidden: c.value !== "snack_meal" }))];
    const note = sampleNote();
    note.activity_setting.selected = ["custom_kitchen_a1"];
    note.behavior = emptySessionNote().behavior;
    note.plan_for_next_session = null;
    const text = (await textLayer(await renderSessionNotePdf(samplePdfInput(note, { signature, form })))).flat().map((l) => l.replace(/^\S+ /, ""));
    expect(text).toContain("Almond Tree NY Inc. - Home Visit Note");
    expect(text).toContain("I confirm this visit took place.");
    expect(text).toEqual(expect.arrayContaining(["Kitchen", "Snack / meal"]));
    for (const gone of ["Circle / whole group", "BEHAVIOR", "PLAN FOR NEXT SESSION"]) expect(text).not.toContain(gone);
    expect(text.join(" ")).toContain("HELP GIVEN TO THE CHILD DURING THE VISIT");
  });
});
