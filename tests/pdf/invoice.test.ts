import { degrees, PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { invoiceLayoutProblem, type InvoiceField, type InvoiceItem, type InvoiceLayout } from "@/lib/invoice/layout";
import { InvoiceFileError, normalizeInvoicePdf } from "@/lib/invoice/normalize";
import { renderInvoice, type InvoiceInput } from "@/lib/invoice/render";
import { parseServicePeriod } from "@/lib/service-form";

type Word = { s: string; x: number; y: number };

/** Text with its position from the top left of the page, as displayed. */
async function pageWords(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const out: { w: number; h: number; words: Word[] }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const words = tc.items.flatMap((it) => {
      if (!("str" in it) || !it.str.trim()) return [];
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]) as [number, number];
      return [{ s: it.str, x: Math.round(x), y: Math.round(y) }];
    });
    out.push({ w: vp.width, h: vp.height, words });
  }
  return out;
}

async function template(opts: { rotate?: number; crop?: boolean; field?: boolean } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([600, 400]);
  page.drawText("OUR INVOICE", { x: 100, y: 350, size: 12, font });
  if (opts.crop) page.setCropBox(50, 40, 500, 340);
  if (opts.field) {
    const f = doc.getForm().createTextField("name");
    f.setText("Prefilled");
    f.addToPage(page, { x: 200, y: 300, width: 120, height: 16 });
  }
  if (opts.rotate) page.setRotation(degrees(opts.rotate));
  return doc.save();
}

let n = 0;
const item = (key: InvoiceField, x: number, y: number, over: Partial<InvoiceItem> = {}): InvoiceItem => ({ id: `i${n++}`, key, page: 0, x, y, w: 150, size: 10, align: "left", ...over });

const input = (sessions: number, teachers = ["Test Teacher"]): InvoiceInput => ({
  org: { name: "Bright Kids", address: "1 Main St", preschoolCode: "X-12" },
  child: { firstName: "Sample", lastName: "Child", nycId: "123456789", dob: "2021-03-14", site: null, mandateFrequency: 3, mandateMinutes: 60, indirectFrequency: null, indirectMinutes: null },
  period: parseServicePeriod("2026-12")!,
  today: "2026-12-31",
  providers: teachers.map((name) => ({
    name,
    certificationNumber: null,
    title: null,
    sessions: Array.from({ length: sessions }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, "0")}`,
      startTime: "09:00",
      endTime: i % 2 ? "09:30" : "10:00",
      missedDate: null,
      type: i % 2 ? ("indirect" as const) : ("direct" as const),
      location: null,
      groupSize: "Individual",
    })),
  })),
});

describe("an organization's own invoice", () => {
  it("prints the data where the admin placed it, continuing on more copies", async () => {
    const t = await normalizeInvoicePdf(await template());
    const layout: InvoiceLayout = {
      pages: t.pages,
      boxes: t.boxes,
      rows: { count: 4, pitch: 20 },
      items: [
        item("child_name", 50, 80),
        item("org_name", 50, 100),
        item("provider_code", 300, 100),
        item("sessions_total", 50, 120),
        item("hours_form", 100, 120),
        item("hours_total", 150, 120),
        item("form_number", 200, 120),
        item("fixed_text", 400, 80, { text: "Rate: see contract" }),
        item("date", 50, 200),
        item("start_time", 250, 200),
        item("direct_mark", 350, 200),
      ],
    };
    const pages = await pageWords(await renderInvoice(t.pdf, layout, input(6)));
    expect(pages).toHaveLength(2);
    const [a, b] = pages as [(typeof pages)[0], (typeof pages)[0]];
    for (const p of pages) {
      const text = p.words.map((w) => w.s);
      for (const s of ["OUR INVOICE", "Sample Child", "Bright Kids", "X-12", "Rate: see contract", "6", "4.5"]) expect(text).toContain(s);
    }
    const at = (p: typeof a, s: string) => p.words.find((w) => w.s === s);
    expect(at(a, "12/01/2026")).toMatchObject({ x: 50, y: 210 }); // top 200 + baseline of 10 pt text
    expect(at(a, "12/04/2026")).toMatchObject({ x: 50, y: 270 });
    expect(at(a, "12/05/2026")).toBeUndefined();
    expect(at(b, "12/05/2026")).toMatchObject({ x: 50, y: 210 });
    expect(at(a, "3")).toBeTruthy(); // hours on the first form
    expect(at(b, "1.5")).toBeTruthy();
    expect(at(a, "1 of 2")).toBeTruthy();
    expect(at(b, "2 of 2")).toBeTruthy();
    expect(a.words.filter((w) => w.s === "X")).toHaveLength(2);
  });

  it("gives each teacher separate copies", async () => {
    const t = await normalizeInvoicePdf(await template());
    const layout: InvoiceLayout = { pages: t.pages, boxes: [], rows: { count: 10, pitch: 15 }, items: [item("teacher_name", 50, 80), item("date", 50, 150)] };
    const pages = await pageWords(await renderInvoice(t.pdf, layout, input(1, ["Teacher One", "Teacher Two"])));
    expect(pages.map((p) => p.words.find((w) => w.s.startsWith("Teacher"))!.s)).toEqual(["Teacher One", "Teacher Two"]);
  });

  it.each([0, 90, 180, 270])("keeps the page as it was displayed when it is cropped and turned %i degrees", async (rotate) => {
    const src = await template({ rotate, crop: true });
    const [before] = await pageWords(src);
    const t = await normalizeInvoicePdf(src);
    const [after] = await pageWords(t.pdf);
    expect(t.pages[0]).toEqual({ w: before!.w, h: before!.h });
    expect(after).toEqual(before);
  });

  it.each([0, 90, 180, 270])("finds fillable fields and keeps what was typed in them (%i degrees)", async (rotate) => {
    const t = await normalizeInvoicePdf(await template({ rotate, field: true }));
    const [page] = await pageWords(t.pdf);
    const typed = page!.words.find((w) => w.s === "Prefilled")!;
    const box = t.boxes[0]!;
    expect(t.boxes).toHaveLength(1);
    expect(typed.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(typed.x).toBeLessThanOrEqual(box.x + box.w + 1);
    expect(typed.y).toBeGreaterThanOrEqual(box.y - 1);
    expect(typed.y).toBeLessThanOrEqual(box.y + box.h + 1);
    expect((await PDFDocument.load(t.pdf)).getForm().getFields()).toHaveLength(0);
  });

  it("explains files it can't use", async () => {
    await expect(normalizeInvoicePdf(new TextEncoder().encode("not a pdf"))).rejects.toThrow(InvoiceFileError);
  });

  it("isn't ready until sessions are listed and fit on the page", () => {
    const base = { pages: [{ w: 600, h: 400 }], rows: { count: 10, pitch: 20 } };
    expect(invoiceLayoutProblem({ ...base, items: [item("child_name", 1, 1)] })).toMatch(/session date/);
    expect(invoiceLayoutProblem({ ...base, items: [item("date", 1, 100)] })).toBeNull();
    expect(invoiceLayoutProblem({ ...base, items: [item("date", 1, 300)] })).toMatch(/runs off/);
  });
});
