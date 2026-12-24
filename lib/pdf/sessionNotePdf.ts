import { promises as fs } from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { SessionNote } from "@/lib/schema/sessionNote";
import {
  ACTIVITY_SETTINGS,
  BEHAVIORS,
  BEHAVIOR_LENGTHS,
  COLLAB_LOG_WITH,
  ENGAGEMENT,
  GOAL_AREAS,
  INTENSITIES,
  PROGRESS,
  PROGRESS_AFTER_BREAK,
  RELATED_PROVIDERS,
  STRATEGIES,
  SUPPORT_DEGREES,
  SUPPORT_TYPES,
} from "@/lib/schema/sessionNote";
import {
  ACTIVITY_LABELS,
  BEHAVIOR_LABELS,
  BEHAVIOR_LENGTH_LABELS,
  COLLAB_LOG_WITH_LABELS,
  ENGAGEMENT_LABELS,
  GOAL_AREA_LABELS,
  INTENSITY_LABELS,
  PROGRESS_AFTER_BREAK_LABELS,
  PROGRESS_LABELS,
  RELATED_PROVIDER_LABELS,
  SECTION_LABELS,
  STRATEGY_LABELS,
  SUPPORT_DEGREE_LABELS,
  SUPPORT_TYPE_LABELS,
} from "@/lib/schema/labels";
import { normalizeSessionNote } from "@/lib/schema/sessionNote";
import { DEFAULT_TERMS, DEFAULT_TIME_ZONE, hexToRgb } from "@/lib/org-defaults";
import { formatDateUS, formatTime12 } from "@/lib/utils";

/**
 * Renders the "SEIT Session Note" as a PDF that mirrors the paper form it started from:
 * same header, same sections in the same order, the same checkbox options (☒ when selected),
 * filled lines, and the signature block. Long narratives continue on a second page with a
 * repeated header. Coordinates below were measured from the original form (US Letter, points).
 */

export type NotePdfInput = {
  /** The organization's settings. Color and logo are optional; the terms default to "NYC ID" and "SEIT". */
  org: { name: string; address: string; logo?: Uint8Array | null; color?: string | null; childIdLabel?: string; staffTerm?: string };
  child: { firstName: string; lastName: string; nycId: string; dob: string };
  seitName: string;
  site: string | null;
  sessionDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;
  mandate: { frequency: number | null; minutes: number | null };
  note: SessionNote;
  /** The teacher-approved session narrative; printed as the last section, above the signature. */
  narrative?: string | null;
  signature: {
    png: Uint8Array;
    signedName: string;
    certificationNumber: string | null;
    title: string | null;
    signedAt: Date;
  } | null;
  version: number;
  amendmentOf?: { signedAt: Date } | null;
  timeZone?: string;
};

// ---------- Page geometry & style (measured from the paper form) ----------
const PAGE_W = 612;
const PAGE_H = 792;
const L = 23; // outer left
const R = 577.5; // outer right
const LABEL_R = 120.5; // label column right edge
const CX = 124.2; // content x
const CR = 574; // content right
const BOTTOM_LIMIT = 762;

type Color = ReturnType<typeof rgb>;
const NAVY = rgb(31 / 255, 47 / 255, 92 / 255);
const BORDER = rgb(154 / 255, 163 / 255, 181 / 255);
const RULE = rgb(201 / 255, 206 / 255, 218 / 255);
const LABEL_BG = rgb(232 / 255, 236 / 255, 245 / 255);
const HEADER_BG = rgb(246 / 255, 248 / 255, 252 / 255);
const TEXT = rgb(0.1, 0.1, 0.12);
const GREY = rgb(0.38, 0.4, 0.45);
const FILL = rgb(0.05, 0.12, 0.35); // filled-in values: dark blue "pen"

const SZ = 8.4; // body text
const LINE = 12.8; // section line pitch
const MAX_SECTION_LINES = 50; // what fits on a continuation page
const CHECK_ON = "☒"; // ☒
const CHECK_OFF = "☐"; // ☐

type Fonts = { reg: PDFFont; bold: PDFFont; ital: PDFFont; sym: PDFFont };

/** Named in the PDF's properties. Neutral, because the organization is already in its title. */
export const PDF_CREATOR = "SEIT Notes";

let fontBytes: Promise<Record<string, Buffer>> | null = null;
export function loadAssets() {
  if (!fontBytes) {
    const dir = path.join(process.cwd(), "assets");
    fontBytes = Promise.all([
      fs.readFile(path.join(dir, "fonts/LiberationSans-Regular.ttf")),
      fs.readFile(path.join(dir, "fonts/LiberationSans-Bold.ttf")),
      fs.readFile(path.join(dir, "fonts/LiberationSans-Italic.ttf")),
      fs.readFile(path.join(dir, "fonts/DejaVuSans.ttf")),
    ]).then(([reg, bold, ital, sym]) => ({ reg, bold, ital, sym }));
  }
  return fontBytes;
}

// ---------- Low-level drawing with a top-left origin ----------

class Canvas {
  constructor(
    public page: PDFPage,
    public f: Fonts,
    /** Color of headings and checked boxes */
    public brand: Color,
  ) {}
  y(t: number) {
    return PAGE_H - t;
  }
  text(s: string, x: number, baseline: number, font: PDFFont, size: number, color = TEXT) {
    if (!s) return;
    this.page.drawText(s, { x, y: this.y(baseline), font, size, color });
  }
  rect(x: number, top: number, w: number, h: number, opts: { fill?: ReturnType<typeof rgb>; border?: ReturnType<typeof rgb>; bw?: number }) {
    this.page.drawRectangle({
      x,
      y: this.y(top + h),
      width: w,
      height: h,
      color: opts.fill,
      borderColor: opts.border,
      borderWidth: opts.border ? (opts.bw ?? 0.75) : 0,
    });
  }
  hline(x1: number, x2: number, t: number, color = BORDER, thickness = 0.75) {
    this.page.drawLine({ start: { x: x1, y: this.y(t) }, end: { x: x2, y: this.y(t) }, thickness, color });
  }
  vline(x: number, t1: number, t2: number, color = BORDER, thickness = 0.75) {
    this.page.drawLine({ start: { x, y: this.y(t1) }, end: { x, y: this.y(t2) }, thickness, color });
  }
}

const w = (font: PDFFont, s: string, size: number) => font.widthOfTextAtSize(s, size);

/** Fit text into width by shrinking font size, then ellipsizing. */
export function fitText(font: PDFFont, s: string, size: number, maxW: number, minSize = 6): { text: string; size: number } {
  let sz = size;
  while (sz > minSize && w(font, s, sz) > maxW) sz -= 0.25;
  if (w(font, s, sz) <= maxW) return { text: s, size: sz };
  let t = s;
  while (t.length > 1 && w(font, t + "…", sz) > maxW) t = t.slice(0, -1);
  return { text: t + "…", size: sz };
}

/** Greedy word wrap (respects explicit newlines). */
export function wrapText(font: PDFFont, s: string, size: number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of s.replace(/\r/g, "").split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const cand = line ? `${line} ${word}` : word;
      if (w(font, cand, size) <= maxW) {
        line = cand;
        continue;
      }
      if (line) out.push(line);
      // Break very long words
      let rest = word;
      while (w(font, rest, size) > maxW) {
        let i = rest.length;
        while (i > 1 && w(font, rest.slice(0, i), size) > maxW) i--;
        out.push(rest.slice(0, i));
        rest = rest.slice(i);
      }
      line = rest;
    }
    out.push(line);
  }
  while (out.length > 1 && out[out.length - 1] === "") out.pop();
  return out;
}

// ---------- Inline flow (checkbox rows with fill-in lines) ----------

type Token =
  | { k: "check"; on: boolean; label: string }
  | { k: "text"; s: string; bold?: boolean }
  | { k: "fill"; s: string | null; min: number } // value on an underline
  | { k: "br" };

type Placed = { x: number; line: number; draw: (c: Canvas, baseline: number) => void };

function layoutTokens(f: Fonts, tokens: Token[], x0: number, x1: number): { placed: Placed[]; lines: number } {
  const placed: Placed[] = [];
  let x = x0;
  let line = 0;
  const gap = w(f.reg, " ", SZ) * 1.9;
  const space = w(f.reg, " ", SZ);
  const newline = () => {
    line++;
    x = x0;
  };
  const ensure = (width: number) => {
    if (x > x0 && x + width > x1) newline();
  };

  for (const t of tokens) {
    if (t.k === "br") {
      newline();
      continue;
    }
    if (t.k === "check") {
      const boxW = w(f.sym, CHECK_OFF, SZ + 0.6);
      const labelW = w(t.on ? f.bold : f.reg, t.label, SZ);
      const total = boxW + space + labelW;
      ensure(total);
      const cx = x;
      const ln = line;
      placed.push({
        x: cx,
        line: ln,
        draw: (c, b) => {
          c.text(t.on ? CHECK_ON : CHECK_OFF, cx, b + 0.4, f.sym, SZ + 0.6, t.on ? c.brand : TEXT);
          c.text(t.label, cx + boxW + space, b, t.on ? f.bold : f.reg, SZ, t.on ? c.brand : TEXT);
        },
      });
      x += total + gap;
      continue;
    }
    if (t.k === "text") {
      const font = t.bold ? f.bold : f.reg;
      const tw = w(font, t.s, SZ);
      ensure(tw);
      const cx = x;
      placed.push({ x: cx, line, draw: (c, b) => c.text(t.s, cx, b, font, SZ, TEXT) });
      x += tw + space;
      continue;
    }
    // fill: value written on an underline; wraps word by word if long
    const value = (t.s ?? "").trim();
    if (!value) {
      ensure(t.min);
      const cx = x;
      placed.push({ x: cx, line, draw: (c, b) => c.hline(cx, cx + t.min, b + 1.6, TEXT, 0.5) });
      x += t.min + gap;
      continue;
    }
    const words = value.replace(/\s+/g, " ").split(" ");
    let seg = "";
    const flush = (s: string, segW: number, forceMin: boolean) => {
      const cx = x;
      const width = forceMin ? Math.max(segW, t.min) : segW;
      placed.push({
        x: cx,
        line,
        draw: (c, b) => {
          c.text(s, cx + 1, b, f.reg, SZ, FILL);
          c.hline(cx, cx + width + 2, b + 1.6, TEXT, 0.5);
        },
      });
      x += width + 2;
    };
    for (const word of words) {
      const cand = seg ? `${seg} ${word}` : word;
      if (x + w(f.reg, cand, SZ) + 2 <= x1) {
        seg = cand;
        continue;
      }
      if (seg) {
        flush(seg, w(f.reg, seg, SZ), false);
        newline();
        seg = word;
      } else {
        // a single word that doesn't fit on this line
        if (x > x0) newline();
        let rest = word;
        while (w(f.reg, rest, SZ) + 2 > x1 - x0) {
          let i = rest.length;
          while (i > 1 && w(f.reg, rest.slice(0, i), SZ) + 2 > x1 - x0) i--;
          flush(rest.slice(0, i), w(f.reg, rest.slice(0, i), SZ), false);
          newline();
          rest = rest.slice(i);
        }
        seg = rest;
      }
    }
    if (seg) flush(seg, w(f.reg, seg, SZ), true);
    x += gap;
  }
  return { placed, lines: line + 1 };
}

const checks = <T extends string>(opts: readonly T[], labels: Record<T, string>, selected: readonly T[]): Token[] =>
  opts.map((o) => ({ k: "check" as const, on: selected.includes(o), label: labels[o] }));

/** Checkbox options split onto rows exactly as on the paper form. */
function rows<T extends string>(opts: readonly T[], labels: Record<T, string>, selected: readonly T[], breaks: number[]): Token[] {
  const out: Token[] = [];
  opts.forEach((o, i) => {
    if (breaks.includes(i)) out.push({ k: "br" });
    out.push({ k: "check", on: selected.includes(o), label: labels[o] });
  });
  return out;
}

// ---------- Sections ----------

type Section = { title: string[]; caption?: string; tokens: Token[]; minLines: number };

/** One box per log entry, so an entry never gets mixed up with the next one. */
function collaborationSections(n: SessionNote): Section[] {
  const caption = SECTION_LABELS.collaboration_log.caption;
  if (!n.collaboration_log.length) {
    return [{ title: ["COLLABORATION LOG"], caption, minLines: 1, tokens: [{ k: "text", s: "No entries for this session." }] }];
  }
  return n.collaboration_log.map((e, i, all) => ({
    title: ["COLLABORATION LOG", ...(all.length > 1 ? [`${i + 1} of ${all.length}`] : [])],
    caption,
    minLines: 3,
    tokens: [
      { k: "text", s: "With:" },
      ...checks(COLLAB_LOG_WITH, COLLAB_LOG_WITH_LABELS, e.with ? [e.with] : []),
      { k: "br" },
      ...(e.with === "related_provider"
        ? ([
            { k: "text", s: "Provider:" },
            ...checks(RELATED_PROVIDERS, RELATED_PROVIDER_LABELS, e.provider_type ? [e.provider_type] : []),
            { k: "br" },
          ] satisfies Token[])
        : []),
      { k: "text", s: e.goals.length > 1 ? "Goals discussed:" : "Goal discussed:" },
      { k: "fill", s: e.goals.map((g, j) => (e.goals.length > 1 ? `(${j + 1}) ${g.goal_text.trim()}` : g.goal_text.trim())).join("  ") || null, min: 330 },
      { k: "br" },
      { k: "text", s: "What was discussed:" },
      { k: "fill", s: e.description, min: 320 },
    ],
  }));
}

function buildSections(n: SessionNote): Section[] {
  const other = (label: string, on: boolean, text: string | null): Token[] => [
    { k: "check", on, label },
    { k: "fill", s: on ? text : null, min: 36 },
  ];
  const goalsText =
    n.goals_addressed
      .filter((g) => g.goal_text.trim())
      .map((g, i, arr) => (arr.length > 1 ? `(${i + 1}) ${g.goal_text.trim()}` : g.goal_text.trim()))
      .join("  ") || null;

  const goalAreaOpts = GOAL_AREAS.filter((a) => a !== "other");
  const strategyOpts = STRATEGIES.filter((s) => s !== "other");
  const engagementOpts = ENGAGEMENT.filter((s) => s !== "other");
  const behaviorOpts = BEHAVIORS.filter((s) => s !== "other");

  const progressTokens: Token[] = [];
  const goalsWithText = n.goals_addressed.filter((g) => g.goal_text.trim() || g.progress);
  const progressGoals = goalsWithText.length ? goalsWithText : n.goals_addressed.slice(0, 1);
  progressGoals.forEach((g, i) => {
    if (i > 0) progressTokens.push({ k: "br" });
    if (progressGoals.length > 1) progressTokens.push({ k: "text", s: `Goal ${i + 1}:`, bold: true });
    progressTokens.push(...checks(PROGRESS, PROGRESS_LABELS, g.progress ? [g.progress] : []));
  });
  progressTokens.push({ k: "br" }, { k: "text", s: "After a break:" });
  progressTokens.push(...checks(PROGRESS_AFTER_BREAK, PROGRESS_AFTER_BREAK_LABELS, n.progress_after_break ? [n.progress_after_break] : []));

  const o = n.child_outcome;
  const fmtNum = (v: number | null) => (v == null ? null : Number.isInteger(v) ? String(v) : v.toFixed(1));

  return [
    {
      title: ["IEP GOAL AREA(S)"],
      caption: SECTION_LABELS.goal_areas.caption,
      minLines: 3,
      tokens: [
        ...rows(goalAreaOpts, GOAL_AREA_LABELS, n.goal_areas.selected, [5]),
        ...other("Other:", n.goal_areas.selected.includes("other"), n.goal_areas.other_text),
        { k: "br" },
        { k: "text", s: "IEP goal or objective addressed:" },
        { k: "fill", s: goalsText, min: 300 },
      ],
    },
    {
      title: ["ACTIVITY / SETTING"],
      caption: SECTION_LABELS.activity_setting.caption,
      minLines: 3,
      tokens: [
        ...rows(ACTIVITY_SETTINGS, ACTIVITY_LABELS, n.activity_setting.selected, [6]),
        { k: "br" },
        { k: "text", s: "Describe the activity:" },
        { k: "fill", s: n.activity_setting.description, min: 330 },
      ],
    },
    {
      title: ["STRATEGIES USED"],
      caption: SECTION_LABELS.strategies_used.caption,
      minLines: 3,
      tokens: [
        ...rows(strategyOpts, STRATEGY_LABELS, n.strategies_used.selected, [6, 12]),
        ...other("Other:", n.strategies_used.selected.includes("other"), n.strategies_used.other_text),
      ],
    },
    {
      title: ["SUPPORT GIVEN"],
      caption: SECTION_LABELS.support_given.caption,
      minLines: 2,
      tokens: [
        { k: "text", s: "Type:" },
        ...checks(SUPPORT_TYPES, SUPPORT_TYPE_LABELS, n.support_given.types),
        { k: "br" },
        { k: "text", s: "Degree:" },
        ...checks(SUPPORT_DEGREES, SUPPORT_DEGREE_LABELS, n.support_given.degree ? [n.support_given.degree] : []),
      ],
    },
    {
      title: ["CHILD'S OUTCOME"],
      minLines: 1,
      tokens: [
        { k: "text", s: "Accuracy / success:" },
        { k: "fill", s: fmtNum(o.accuracy_percent), min: 28 },
        { k: "text", s: "%     or" },
        { k: "fill", s: fmtNum(o.successes), min: 28 },
        { k: "text", s: "of" },
        { k: "fill", s: fmtNum(o.opportunities), min: 28 },
        { k: "text", s: "opportunities" },
      ],
    },
    {
      title: ["CHILD RESPONSE /", "ENGAGEMENT"],
      minLines: 2,
      tokens: [
        ...rows(engagementOpts, ENGAGEMENT_LABELS, n.child_response_engagement.selected, [4]),
        ...other("Other:", n.child_response_engagement.selected.includes("other"), n.child_response_engagement.other_text),
      ],
    },
    {
      title: ["PROGRESS TOWARD", "GOAL"],
      caption: SECTION_LABELS.progress.caption,
      minLines: 2,
      tokens: progressTokens,
    },
    {
      title: ["BEHAVIOR"],
      caption: SECTION_LABELS.behavior.caption,
      minLines: 4,
      tokens: [
        ...rows(behaviorOpts, BEHAVIOR_LABELS, n.behavior.selected, [6]),
        ...other("Other:", n.behavior.selected.includes("other"), n.behavior.other_text),
        { k: "br" },
        { k: "text", s: "Before (trigger):" },
        { k: "fill", s: n.behavior.trigger, min: 150 },
        { k: "text", s: "What helped:" },
        { k: "fill", s: n.behavior.what_helped, min: 130 },
        { k: "br" },
        { k: "text", s: "Length:" },
        ...checks(BEHAVIOR_LENGTHS, BEHAVIOR_LENGTH_LABELS, n.behavior.length ? [n.behavior.length] : []),
        { k: "text", s: "  Intensity:" },
        ...checks(INTENSITIES, INTENSITY_LABELS, n.behavior.intensity ? [n.behavior.intensity] : []),
      ],
    },
    ...collaborationSections(n),
  ];
}

const fmtDateTz = (d: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, month: "2-digit", day: "2-digit", year: "numeric" }).format(d);

// ---------- Main ----------

export async function renderSessionNotePdf(input: NotePdfInput): Promise<Uint8Array> {
  const assets = await loadAssets();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f: Fonts = {
    reg: await doc.embedFont(assets.reg!, { subset: true }),
    bold: await doc.embedFont(assets.bold!, { subset: true }),
    ital: await doc.embedFont(assets.ital!, { subset: true }),
    sym: await doc.embedFont(assets.sym!, { subset: true }),
  };
  const { org } = input;
  const logo = org.logo ? await doc.embedPng(org.logo) : null;
  const brand = org.color ? rgb(...(hexToRgb(org.color).map((v) => v / 255) as [number, number, number])) : NAVY;
  const staff = org.staffTerm || DEFAULT_TERMS.staffTerm;
  const STAFF = staff.toUpperCase();
  const idLabel = org.childIdLabel || DEFAULT_TERMS.childIdLabel;
  const noteName = `${staff} Session Note`;
  const orgNoteName = [org.name, noteName].filter(Boolean).join(" - ");
  const sigImage = input.signature ? await doc.embedPng(input.signature.png) : null;
  const note = normalizeSessionNote(input.note);
  const tz = input.timeZone ?? DEFAULT_TIME_ZONE;
  const childName = `${input.child.firstName} ${input.child.lastName}`;
  const stamp = input.signature?.signedAt ?? new Date(0);

  doc.setTitle(`${noteName} – ${childName} – ${formatDateUS(input.sessionDate)}`);
  doc.setAuthor(input.seitName);
  doc.setSubject([org.name, noteName].filter(Boolean).join(" "));
  doc.setCreator(PDF_CREATOR);
  doc.setProducer(PDF_CREATOR);
  doc.setCreationDate(stamp);
  doc.setModificationDate(stamp);

  const pages: Canvas[] = [];
  const newPage = () => {
    const c = new Canvas(doc.addPage([PAGE_W, PAGE_H]), f, brand);
    pages.push(c);
    return c;
  };

  // ----- Page 1 title block -----
  let c = newPage();
  const title = orgNoteName;
  if (logo) {
    const s = logo.scaleToFit(72, 45);
    c.page.drawImage(logo, { x: 26, y: c.y(19 + (45 + s.height) / 2), width: s.width, height: s.height });
  }
  const tFit = fitText(f.bold, title, 15.5, 440);
  c.text(tFit.text, R - w(f.bold, tFit.text, tFit.size), 45.5, f.bold, tFit.size, brand);
  const sub = [org.address, "One note for every direct session"].filter(Boolean).join("  |  ");
  c.text(sub, R - w(f.reg, sub, 7.6), 56, f.reg, 7.6, GREY);
  if (input.version > 1) {
    const am = `Amended note (version ${input.version})${input.amendmentOf ? ` – replaces the note signed ${fmtDateTz(input.amendmentOf.signedAt, tz)}` : ""}`;
    c.text(am, R - w(f.bold, am, 7), 64, f.bold, 7, rgb(0.6, 0.35, 0));
  }
  c.hline(23.5, 578, 67, brand, 1.5);

  // ----- Header grid -----
  const HT = 72.5;
  c.rect(L, HT, R - L, 96, { fill: HEADER_BG, border: BORDER });
  for (const t of [93, 113.5, 136]) c.hline(L, R, t);
  for (const x of [261, 433.5]) c.vline(x, HT, 113.5);
  for (const x of [95, 167, 279, 415.5]) c.vline(x, 113.5, 136);
  c.vline(318.5, 136, 168.5);

  const label = (s: string, x: number, b: number) => c.text(s, x, b, f.bold, 6.3, brand);
  const value = (s: string, x: number, b: number, maxW: number) => {
    const v = fitText(f.reg, s, 9, maxW);
    c.text(v.text, x, b, f.reg, v.size, FILL);
  };
  label("CHILD NAME", 26.5, 79.6);
  value(childName, 26.5, 89.8, 230);
  label(`${idLabel.toUpperCase()} #`, 264.1, 79.6);
  value(input.child.nycId, 264.1, 89.8, 165);
  label("DATE OF BIRTH", 436.9, 79.6);
  value(formatDateUS(input.child.dob), 436.9, 89.8, 136);
  label(`${STAFF} NAME`, 26.5, 100.2);
  value(input.seitName, 26.5, 110.3, 230);
  label("SITE / LOCATION", 264.1, 100.2);
  value(input.site ?? "", 264.1, 110.3, 165);
  label("SESSION DATE", 436.9, 100.2);
  value(formatDateUS(input.sessionDate), 436.9, 110.3, 136);

  label("START TIME", 26.5, 120.9);
  value(formatTime12(input.startTime), 26.5, 131.3, 66);
  label("END TIME", 98.5, 120.9);
  value(formatTime12(input.endTime), 98.5, 131.3, 66);
  label("TYPE", 170.4, 120.9);
  label("FORMAT", 282.1, 120.9);
  label("IEP MANDATE (freq x duration)", 418.9, 120.9);

  const inlineAt = (tokens: Token[], x0: number, x1: number, baseline: number) => {
    const lay = layoutTokens(f, tokens, x0, x1);
    for (const p of lay.placed) p.draw(c, baseline + p.line * 9.8);
  };
  inlineAt(
    [
      { k: "check", on: note.session_type === "direct", label: "Direct" },
      { k: "check", on: note.session_type === "indirect", label: "Indirect" },
    ],
    170.4,
    277,
    131.3,
  );
  inlineAt(
    [
      { k: "check", on: note.format.type === "individual", label: "Individual" },
      { k: "check", on: note.format.type === "group", label: "Group of" },
      { k: "fill", s: note.format.group_size != null ? String(note.format.group_size) : null, min: 16 },
    ],
    282.1,
    414,
    131.3,
  );
  inlineAt(
    [
      { k: "fill", s: input.mandate.frequency != null ? String(input.mandate.frequency) : null, min: 16 },
      { k: "text", s: "x" },
      { k: "fill", s: input.mandate.minutes != null ? String(input.mandate.minutes) : null, min: 16 },
      { k: "text", s: "min / wk" },
    ],
    418.9,
    576,
    131.3,
  );

  label("MAKE-UP SESSION", 26.5, 143.1);
  label("SESSION SHORTENED", 321.6, 143.1);
  const mu = note.make_up_session;
  inlineAt(
    [
      { k: "check", on: mu.is_make_up, label: "Yes" },
      { k: "text", s: "Date of missed session:" },
      { k: "fill", s: mu.missed_session_date ? formatDateUS(mu.missed_session_date) : null, min: 56 },
      { k: "br" },
      { k: "text", s: "Reason:" },
      { k: "check", on: mu.reason === "provider_absence", label: "Provider absence" },
      { k: "check", on: mu.reason === "student_absence", label: "Student absence" },
    ],
    26.5,
    316,
    153.6,
  );
  const sh = note.session_shortened;
  inlineAt(
    [
      { k: "check", on: sh.is_shortened, label: "Yes" },
      { k: "text", s: "Face-to-face minutes:" },
      { k: "fill", s: sh.face_to_face_minutes != null ? String(sh.face_to_face_minutes) : null, min: 30 },
      { k: "br" },
      { k: "text", s: "Reason (required):" },
      { k: "fill", s: sh.reason ? fitText(f.reg, sh.reason, SZ, 180).text : null, min: 120 },
    ],
    321.6,
    576,
    153.6,
  );

  // ----- Sections table -----
  let top = 172.5;
  const sections = buildSections(note);
  const drawSection = (s: Section) => {
    const lay = layoutTokens(f, s.tokens, CX, CR);
    // A section longer than a page (many long goals in a collaboration) is split over several boxes.
    for (let from = 0; from < lay.lines; from += MAX_SECTION_LINES) {
      const placed = lay.placed.filter((p) => p.line >= from && p.line < from + MAX_SECTION_LINES).map((p) => ({ ...p, line: p.line - from }));
      drawSectionBox(s, placed, Math.max(s.minLines, Math.min(lay.lines - from, MAX_SECTION_LINES)));
    }
  };
  const drawSectionBox = (s: Section, placed: Placed[], lines: number) => {
    const h = 13.9 + (lines - 1) * LINE;
    if (top + h > BOTTOM_LIMIT) {
      c = continuationPage();
      top = c === pages[0] ? top : 84;
    }
    c.rect(L, top, LABEL_R - L, h, { fill: LABEL_BG });
    c.rect(L, top, R - L, h, { border: BORDER });
    c.vline(LABEL_R, top, top + h);
    // label block, vertically centred
    const blockH = s.title.length * 9.2 + (s.caption ? 7.2 : 0);
    let lb = top + (h - blockH) / 2 + 7.2;
    for (const t of s.title) {
      c.text(t, 26.5, lb, f.bold, 7.7, brand);
      lb += 9.2;
    }
    if (s.caption) c.text(s.caption, 26.5, lb - 1.6, f.ital, 5.6, GREY);
    for (const p of placed) p.draw(c, top + 9.3 + p.line * LINE);
    top += h;
  };

  const continuationPage = () => {
    const p = newPage();
    p.text(`${orgNoteName} (continued)`, L, 40, f.bold, 11, brand);
    const info = `${childName}   ·   ${idLabel} # ${input.child.nycId}   ·   Session date ${formatDateUS(input.sessionDate)}   ·   ${formatTime12(input.startTime)}–${formatTime12(input.endTime)}`;
    p.text(fitText(f.reg, info, 8.5, R - L).text, L, 54, f.reg, 8.5, TEXT);
    p.hline(23.5, 578, 62, brand, 1.5);
    return p;
  };

  for (const s of sections) drawSection(s);

  // ----- Ruled text boxes (performance / plan), splittable across pages -----
  const ruledBox = (titleText: string, caption: string, text: string | null, minLines: number, gapBefore: number) => {
    const lines = wrapText(f.reg, text ?? "", 9, CR - 30);
    const all = lines.length ? lines : [""];
    while (all.length < minLines) all.push("");
    let idx = 0;
    let first = true;
    while (idx < all.length) {
      top += gapBefore;
      const avail = Math.floor((BOTTOM_LIMIT - 50 - top - 30) / 18) + 1;
      if (avail < 2 && idx < all.length) {
        c = continuationPage();
        top = 70;
        continue;
      }
      const take = Math.min(all.length - idx, avail);
      const remaining = all.length - idx - take;
      const chunk = all.slice(idx, idx + take);
      const h = 30 + (chunk.length - 1) * 18;
      c.rect(L, top, R - L, h, { border: BORDER });
      const t = first ? titleText : `${titleText} (continued)`;
      c.text(t, 27, top + 9.2, f.bold, 8.6, brand);
      if (first && caption) c.text(caption, 27 + w(f.bold, t, 8.6) + 5, top + 9.2, f.ital, 5.8, GREY);
      chunk.forEach((ln, i) => {
        const b = top + 25.5 + i * 18;
        c.text(ln, 29, b, f.reg, 9, FILL);
        if (i < chunk.length - 1) c.hline(L, R, b + 4, RULE, 0.75);
      });
      top += h;
      idx += take;
      first = false;
      if (remaining > 0) {
        c.text("(continued on next page)", R - w(f.ital, "(continued on next page)", 7), top + 9, f.ital, 7, GREY);
        c = continuationPage();
        top = 70;
        gapBefore = 0;
      }
    }
  };

  ruledBox(SECTION_LABELS.child_performance_narrative.title, SECTION_LABELS.child_performance_narrative.caption, note.child_performance_narrative, 5, 4);
  ruledBox(SECTION_LABELS.plan_for_next_session.title, SECTION_LABELS.plan_for_next_session.caption, note.plan_for_next_session, 2, 3);
  const narrative = input.narrative?.trim();
  if (narrative) ruledBox("SESSION NARRATIVE", `Built from this note's answers and approved by the ${staff}.`, narrative, 2, 3);

  // ----- Signature block + footer (kept together) -----
  const SIG_H = 40;
  if (top + 5 + SIG_H + 18 > BOTTOM_LIMIT) {
    c = continuationPage();
    top = 70;
  }
  top += 5;
  c.rect(L, top, R - L, SIG_H, { border: BORDER });
  c.vline(246.5, top, top + SIG_H);
  c.vline(448, top, top + SIG_H);
  label(`${STAFF} SIGNATURE`, 26.5, top + 7.3);
  label(`${STAFF} CERTIFICATION # / TITLE`, 249.7, top + 7.3);
  label("DATE SIGNED", 451.2, top + 7.3);
  if (input.signature && sigImage) {
    const maxW = 214;
    const maxH = SIG_H - 12;
    const scale = Math.min(maxW / sigImage.width, maxH / sigImage.height);
    const iw = sigImage.width * scale;
    const ih = sigImage.height * scale;
    c.page.drawImage(sigImage as PDFImage, { x: 27, y: c.y(top + SIG_H - 2), width: iw, height: ih });
    const certLine = [input.signature.certificationNumber, input.signature.title].filter(Boolean).join(" / ");
    const cf = fitText(f.reg, certLine, 9, 192);
    c.text(cf.text, 249.7, top + 22, f.reg, cf.size, FILL);
    const nf = fitText(f.ital, input.signature.signedName, 7, 192);
    c.text(nf.text, 249.7, top + 33, f.ital, nf.size, GREY);
    const dateSigned = fmtDateTz(input.signature.signedAt, tz);
    const timeSigned = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(input.signature.signedAt);
    c.text(dateSigned, 451.2, top + 22, f.reg, 9, FILL);
    c.text(timeSigned, 451.2, top + 33, f.ital, 7, GREY);
  }
  top += SIG_H;
  const footer =
    "I certify that I provided this session as recorded. Keep the original note in the child's file. Each note should name one IEP goal, the activity, the support you gave, and how the child did. The weekly DOE SEIT Service Form is separate and still needs its required signatures.";
  wrapText(f.ital, footer, 5.8, R - 29).forEach((ln, i) => c.text(ln, 28.9, top + 8 + i * 6.9, f.ital, 5.8, GREY));

  // ----- Page numbers -----
  if (pages.length > 1) {
    pages.forEach((p, i) => {
      const s = `Page ${i + 1} of ${pages.length}`;
      p.text(s, R - w(f.reg, s, 7), PAGE_H - 20, f.reg, 7, GREY);
    });
  }

  return doc.save();
}
