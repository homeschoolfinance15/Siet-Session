import { describe, expect, it } from "vitest";
import { renderServiceFormPdf, type ServiceFormInput, type ServiceFormSession } from "@/lib/pdf/serviceFormPdf";
import { parseServicePeriod } from "@/lib/service-form";

async function pageTexts(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    out.push(tc.items.map((it) => ("str" in it ? it.str : "")).join("|"));
  }
  return out;
}

const session = (day: number, over: Partial<ServiceFormSession> = {}): ServiceFormSession => ({
  date: `2026-12-${String(day).padStart(2, "0")}`,
  startTime: "09:00",
  endTime: "10:00",
  missedDate: null,
  type: "direct",
  location: "Little Stars Preschool",
  groupSize: "Individual",
  ...over,
});

const input = (providers: ServiceFormInput["providers"]): ServiceFormInput => ({
  orgName: "Almond Tree NY Inc.",
  preschoolCode: null,
  child: { firstName: "Sample", lastName: "Child", nycId: "123456789", site: "Little Stars Preschool", mandateFrequency: 7.5, mandateMinutes: 60, indirectFrequency: null, indirectMinutes: null },
  period: parseServicePeriod("2026-12")!,
  providers,
});

describe("SEIT Service Form PDF", () => {
  it("fills the form from the sessions", async () => {
    const [p, ...rest] = await pageTexts(
      await renderServiceFormPdf(input([{ name: "Test Teacher", sessions: [session(1), session(2, { type: "indirect", groupSize: "3", missedDate: "2026-11-24" })] }])),
    );
    expect(rest).toHaveLength(0);
    for (const t of ["Sample Child", "123456789", "7.5 x / week", "60 min", "Almond Tree NY Inc.", "NYC Preschool Code:", "Month: December 2026", "12/01/2026", "9:00 AM", "10:00 AM", "11/24/2026", "Indirect", "Total Sessions:"]) {
      expect(p).toContain(t);
    }
    expect(p!.match(/Little Stars Preschool/g)).toHaveLength(3); // header + two sessions, not the director's block
    expect(p).not.toContain("Form 1 of");
  });

  it("continues on more forms after ten sessions, each with its total and signature block", async () => {
    const pages = await pageTexts(await renderServiceFormPdf(input([{ name: "Test Teacher", sessions: Array.from({ length: 23 }, (_, i) => session(i + 1)) }])));
    expect(pages).toHaveLength(3);
    for (const p of pages) {
      expect(p).toContain("Signature of Provider");
      expect(p).toContain("23 in this month across 3 forms");
    }
    expect(pages[0]).toContain("12/10/2026");
    expect(pages[0]).not.toContain("12/11/2026");
    expect(pages[2]).toContain("12/23/2026");
  });

  it("gives each teacher a separate form", async () => {
    const pages = await pageTexts(await renderServiceFormPdf(input([{ name: "Teacher One", sessions: [session(1)] }, { name: "Teacher Two", sessions: [session(2)] }])));
    expect(pages).toHaveLength(2);
    expect(pages[0]).not.toContain("Teacher Two");
    expect(pages[1]).toContain("Teacher Two");
  });
});
