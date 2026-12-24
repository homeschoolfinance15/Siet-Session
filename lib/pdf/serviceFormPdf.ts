import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import { fitText, loadAssets } from "@/lib/pdf/sessionNotePdf";
import { NYC_PRESCHOOL_CODE, type ServicePeriod } from "@/lib/service-form";
import { formatDateUS, formatTime12, type Mandate } from "@/lib/utils";

/**
 * Renders the DOE "Special Education Itinerant Teacher Services – Service Form", filled in from
 * signed sessions, for printing. Same wording and layout as the paper form (US Letter landscape;
 * coordinates measured from it, in points from the top left). Ten sessions fit on a form, so a
 * longer period continues on more copies, each with its own signature block: a signature covers
 * the sessions "identified above" it. Signatures, dates and anything the app doesn't know stay
 * blank to be written by hand.
 */

export type ServiceFormSession = {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;
  missedDate: string | null;
  type: "direct" | "indirect" | null;
  location: string | null;
  /** "Individual" or the number of children */
  groupSize: string | null;
};

export type ServiceFormInput = {
  /** The 4410 SEIT provider agency (the organization name in Settings). */
  orgName: string;
  child: { firstName: string; lastName: string; nycId: string; site: string | null } & Mandate;
  period: ServicePeriod;
  /** One set of forms per teacher, because each certifies only their own sessions. */
  providers: { name: string; sessions: ServiceFormSession[] }[];
  preschoolCode?: string | null;
};

const PAGE_W = 792;
const PAGE_H = 612;
export const ROWS_PER_FORM = 10;
const ROW_H = 28.93;
const ROWS_TOP = 93.7;
const BLACK = rgb(0, 0, 0);
const FILL = rgb(0.05, 0.12, 0.35); // filled-in values: dark blue "pen"
const SZ = 8.7;
const SMALL = 7.9;

/** "3 direct, 1 indirect" when the child has both mandates, otherwise just the direct value. */
function both(direct: number | null, indirect: number | null, unit: string) {
  if (indirect == null) return direct == null ? "" : `${direct}${unit}`;
  return [direct != null && `${direct} direct`, `${indirect} indirect`].filter(Boolean).join(", ");
}

export async function renderServiceFormPdf(input: ServiceFormInput): Promise<Uint8Array> {
  const assets = await loadAssets();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const reg = await doc.embedFont(assets.reg!, { subset: true });
  const bold = await doc.embedFont(assets.bold!, { subset: true });
  const ital = await doc.embedFont(assets.ital!, { subset: true });
  const { child, period } = input;
  const preschoolCode = input.preschoolCode ?? NYC_PRESCHOOL_CODE;
  const childName = `${child.firstName} ${child.lastName}`;
  doc.setTitle(`SEIT Service Form – ${childName} – ${period.label}`);
  doc.setCreator("Almond Tree SEIT Notes");
  doc.setProducer("Almond Tree SEIT Notes");

  const drawForm = (seitName: string, rows: ServiceFormSession[], sheet: number, sheets: number, total: number) => {
    const page = doc.addPage([PAGE_W, PAGE_H]);
    const text = (s: string, x: number, baseline: number, size = SZ, font: PDFFont = reg, color = BLACK) =>
      page.drawText(s, { x, y: PAGE_H - baseline, size, font, color });
    const line = (x1: number, y1: number, x2: number, y2: number) =>
      page.drawLine({ start: { x: x1, y: PAGE_H - y1 }, end: { x: x2, y: PAGE_H - y2 }, thickness: 0.5, color: BLACK });
    const box = (x: number, top: number, right: number, bottom: number) =>
      page.drawRectangle({ x, y: PAGE_H - bottom, width: right - x, height: bottom - top, borderWidth: 0.5, borderColor: BLACK });
    /** Printed label, then its fill-in line from x1 to x2 with the value on it. */
    const field = (label: string, x: number, x1: number, x2: number, baseline: number, value: string | null) => {
      const l = fitText(reg, label, SZ, x1 - x - 1);
      text(l.text, x, baseline, l.size);
      line(x1, baseline + 1.2, x2, baseline + 1.2);
      if (!value) return;
      const v = fitText(reg, value, SZ, x2 - x1 - 3, 5);
      text(v.text, x1 + 1.5, baseline - 0.6, v.size, reg, FILL);
    };

    // ----- Title and header -----
    const title = "Special Education Itinerant Teacher Services – Service Form";
    const titleSize = 12.4;
    const titleW = bold.widthOfTextAtSize(title, titleSize);
    text(title, (PAGE_W - titleW) / 2, 27.6, titleSize, bold);
    line((PAGE_W - titleW) / 2, 29.6, (PAGE_W + titleW) / 2, 29.6);
    box(30.6, 31.6, 761.5, 68.9);
    field("Student Name:", 36, 99.5, 288, 41.5, childName);
    field("NYC ID#:", 290.3, 327.8, 468, 41.5, child.nycId);
    field("Provider Name:", 36, 101.9, 288, 53.6, seitName);
    const agency = fitText(reg, `4410 SEIT Provider:  ${input.orgName}`, SZ, 205);
    text(agency.text, 290.3, 53.6, agency.size);
    field("NYC Preschool Code:", 500, 583, 720, 53.6, preschoolCode);
    field("Frequency:", 36, 83.5, 144, 65.9, both(child.mandateFrequency, child.indirectFrequency, " x / week"));
    field("Duration:", 146.3, 187.1, 252, 65.9, both(child.mandateMinutes, child.indirectMinutes, " min"));
    field("Group Size:", 254.3, 302.9, 360, 65.9, null); // the app doesn't store the IEP's group size
    field("Language:", 364.6, 408.2, 504, 65.9, null); // nor its language
    field("Location:", 508.6, 548.2, 720, 65.9, child.site);
    const span = `${period.kind === "month" ? "Month" : "Week"}: ${period.label}`;
    text(span, 761.5 - bold.widthOfTextAtSize(span, SZ), 90.8, SZ, bold, FILL);
    text(
      "Directions: Fill out one form per week. The relevant signature must attest to sessions occurring during the preceding week.",
      36, 90.8, 8.4, ital,
    );

    // ----- Session rows -----
    box(30.6, ROWS_TOP, 761.5, 397.7);
    for (let i = 0; i < ROWS_PER_FORM; i++) {
      const s = rows[i];
      const top = ROWS_TOP + i * ROW_H;
      const b1 = top + 11.9;
      const b2 = top + 26.1;
      field("Date:", 36, 60.2, 144, b1, s ? formatDateUS(s.date) : null);
      field("Start Time:", 146.3, 193.2, 252, b1, s ? formatTime12(s.startTime) : null);
      field("End Time:", 254.3, 297.1, 360, b1, s ? formatTime12(s.endTime) : null);
      field("If make-up, date of missed session:", 361.5, 504.8, 576, b1, s?.missedDate ? formatDateUS(s.missedDate) : null);
      field("Type (Direct/Indirect):", 36, 128.7, 180, b2, s?.type ? (s.type === "direct" ? "Direct" : "Indirect") : null);
      field("Location:", 182.3, 219.6, 468, b2, s?.location ?? null);
      field("Group Size:", 470.4, 516.7, 576, b2, s?.groupSize ?? null);
      line(30.6, top + ROW_H, 761.5, top + ROW_H);
    }
    field("Total Sessions:", 36, 108, 144, 394.3, String(rows.length));
    if (sheets > 1) text(`on this form; ${total} in this ${period.kind} across ${sheets} forms`, 148, 394.3, SMALL, reg, FILL);

    // ----- Certifications (signed by hand) -----
    box(30.6, 403, 750.2, 568.4);
    line(280.4, 403, 280.4, 568.4);
    line(530.2, 403, 530.2, 568.4);
    const lines = (ls: string[], x: number, maxW: number) => {
      const size = Math.min(...ls.map((l) => fitText(reg, l, SMALL, maxW).size));
      ls.forEach((l, i) => text(l, x, 411.8 + i * 11, size));
    };
    const small = (s: string, x: number, b: number) => text(s, x, b, SMALL);
    lines(
      [
        "I hereby certify that I have provided SEIT services on the dates",
        "for the duration indicated herein. I understand that when",
        "completed and filed, this form becomes a record of the",
        "Department of Education and that any material",
        "misrepresentation may subject me to criminal, civil and/or",
        "administrative action.",
      ],
      36, 240,
    );
    line(36, 490, 252, 490);
    small("Signature of Provider", 36, 499.8);
    small("Date", 216, 499.8);
    const printed = fitText(reg, seitName, SZ, 170);
    text(printed.text, 37.5, 534, printed.size, reg, FILL);
    line(36, 536.4, 252, 536.4);
    small("Print Provider Name", 36, 546.1);
    small("Date", 216, 546.1);

    lines(
      [
        "By my signature I acknowledge that I have reviewed this SEIT",
        "services form and that, to the best of my knowledge, the",
        "sessions identified above as having occurred in the child care",
        "location were provided as indicated.",
      ],
      285.9, 240,
    );
    line(285.9, 468, 519, 468);
    small("Name of Child Care Location", 285.9, 477.8);
    small("Phone Number", 462.9, 477.8);
    line(285.9, 501, 519, 501);
    small("Print Name of Director/Designee", 285.9, 510.7);
    small("Title", 466.8, 510.7);
    small("Of Child Care Location", 285.9, 521.7);
    line(285.9, 545, 519, 545);
    small("Signature of Director/Designee", 285.9, 554.8);
    small("Date", 465.9, 554.8);
    small("of Child Care Location", 285.9, 565.2);

    lines(
      [
        "By my signature I acknowledge that I have reviewed this",
        "SEIT services form and that, to the best of my",
        "knowledge, the sessions identified above as having",
        "occurred at a site other than the child care location were",
        "provided as indicated.",
      ],
      535.6, 211,
    );
    line(535.6, 490, 715.6, 490);
    small("Signature of Parent", 535.6, 499.8);
    small("Date", 679.7, 499.8);
    line(535.6, 524.1, 715.6, 524.1);
    small("Print Parent Name", 535.6, 534);

    text("Revised 2/22/2017", 36, 588.5, 7, ital);
    if (sheets > 1) {
      const n = `Form ${sheet} of ${sheets}`;
      text(n, 750.2 - reg.widthOfTextAtSize(n, 7), 588.5, 7);
    }
  };

  for (const p of input.providers) {
    const sheets = Math.max(1, Math.ceil(p.sessions.length / ROWS_PER_FORM));
    for (let i = 0; i < sheets; i++) {
      drawForm(p.name, p.sessions.slice(i * ROWS_PER_FORM, (i + 1) * ROWS_PER_FORM), i + 1, sheets, p.sessions.length);
    }
  }
  return doc.save();
}
