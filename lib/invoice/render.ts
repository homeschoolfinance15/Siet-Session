import "server-only";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import { fitText, loadAssets, PDF_CREATOR } from "@/lib/pdf/sessionNotePdf";
import type { ServiceFormSession } from "@/lib/pdf/serviceFormPdf";
import type { ServicePeriod } from "@/lib/service-form";
import { durationMinutes, formatDateUS, formatTime12, fromISODate, mandateLabel, type Mandate } from "@/lib/utils";
import { isRowField, itemBaseline, type InvoiceLayout, type PageField, type RowField } from "./layout";

export type InvoiceProvider = { name: string; certificationNumber: string | null; title: string | null; sessions: ServiceFormSession[] };

export type InvoiceInput = {
  org: { name: string; address: string; preschoolCode: string | null };
  child: { firstName: string; lastName: string; nycId: string; dob: string; site: string | null } & Mandate;
  period: ServicePeriod;
  /** "YYYY-MM-DD" in the organization's time zone */
  today: string;
  /** Each teacher gets separate forms, because each signs only for their own sessions. */
  providers: InvoiceProvider[];
};

const FILL = rgb(0.05, 0.12, 0.35); // same dark blue "pen" as the standard form

const minutesOf = (s: ServiceFormSession) => Math.max(0, durationMinutes(s.startTime, s.endTime) ?? 0);
const hours = (sessions: ServiceFormSession[]) => String(Math.round((sessions.reduce((n, s) => n + minutesOf(s), 0) / 60) * 100) / 100);
const str = (n: number | null) => (n == null ? "" : String(n));

function pageValues(input: InvoiceInput, p: InvoiceProvider, onForm: ServiceFormSession[], form: number, forms: number): Record<Exclude<PageField, "fixed_text">, string> {
  const { org, child, period } = input;
  return {
    child_name: `${child.firstName} ${child.lastName}`,
    child_first: child.firstName,
    child_last: child.lastName,
    child_id: child.nycId,
    child_dob: formatDateUS(child.dob),
    site: child.site ?? "",
    mandate: mandateLabel(child),
    direct_frequency: str(child.mandateFrequency),
    direct_minutes: str(child.mandateMinutes),
    indirect_frequency: str(child.indirectFrequency),
    indirect_minutes: str(child.indirectMinutes),
    teacher_name: p.name,
    teacher_certification: p.certificationNumber ?? "",
    teacher_title: p.title ?? "",
    org_name: org.name,
    org_address: org.address,
    provider_code: org.preschoolCode ?? "",
    period: period.label,
    period_start: formatDateUS(period.from),
    period_end: formatDateUS(period.to),
    print_date: formatDateUS(input.today),
    sessions_form: String(onForm.length),
    sessions_total: String(p.sessions.length),
    hours_form: hours(onForm),
    hours_total: hours(p.sessions),
    direct_hours_total: hours(p.sessions.filter((s) => s.type === "direct")),
    indirect_hours_total: hours(p.sessions.filter((s) => s.type === "indirect")),
    form_number: `${form} of ${forms}`,
  };
}

function rowValues(s: ServiceFormSession, number: number): Record<RowField, string> {
  return {
    row_number: String(number),
    date: formatDateUS(s.date),
    weekday: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(fromISODate(s.date)),
    start_time: formatTime12(s.startTime),
    end_time: formatTime12(s.endTime),
    minutes: String(minutesOf(s)),
    hours: hours([s]),
    type: s.type === "direct" ? "Direct" : s.type === "indirect" ? "Indirect" : "",
    direct_mark: s.type === "direct" ? "X" : "",
    indirect_mark: s.type === "indirect" ? "X" : "",
    group_size: s.groupSize ?? "",
    location: s.location ?? "",
    missed_date: s.missedDate ? formatDateUS(s.missedDate) : "",
  };
}

/**
 * Prints session data on an organization's own invoice (a PDF from normalizeInvoicePdf).
 * More sessions than the invoice has lines continue on more copies of it.
 */
export async function renderInvoice(template: Uint8Array, layout: InvoiceLayout, input: InvoiceInput): Promise<Uint8Array> {
  const assets = await loadAssets();
  const src = await PDFDocument.load(template);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(assets.reg!, { subset: true });
  // Embedded once and drawn on every copy, so long invoices stay small.
  const backgrounds = await doc.embedPages(src.getPages());
  doc.setTitle(`Invoice – ${input.child.firstName} ${input.child.lastName} – ${input.period.label}`);
  doc.setCreator(PDF_CREATOR);
  doc.setProducer(PDF_CREATOR);

  const { count, pitch } = layout.rows;
  for (const p of input.providers) {
    const forms = Math.max(1, Math.ceil(p.sessions.length / count));
    for (let f = 0; f < forms; f++) {
      const onForm = p.sessions.slice(f * count, (f + 1) * count);
      const once = pageValues(input, p, onForm, f + 1, forms);
      const lines = onForm.map((s, i) => rowValues(s, f * count + i + 1));
      backgrounds.forEach((bg, index) => {
        const page = doc.addPage([bg.width, bg.height]);
        page.drawPage(bg, { x: 0, y: 0, width: bg.width, height: bg.height });
        for (const item of layout.items) {
          if (item.page !== index) continue;
          const print = (value: string, top: number) => {
            const clean = value.replace(/\s+/g, " ").trim();
            if (!clean) return;
            const t = fitText(font, clean, item.size, item.w, 4);
            const free = item.w - font.widthOfTextAtSize(t.text, t.size);
            const x = item.x + (item.align === "left" ? 0 : item.align === "right" ? free : free / 2);
            page.drawText(t.text, { x, y: bg.height - top - itemBaseline(item.size), size: t.size, font, color: FILL });
          };
          const key = item.key;
          if (isRowField(key)) lines.forEach((l, i) => print(l[key], item.y + i * pitch));
          else print(key === "fixed_text" ? (item.text ?? "") : once[key], item.y);
        }
      });
    }
  }
  return doc.save();
}
