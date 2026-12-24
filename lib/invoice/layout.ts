import { z } from "zod";

/**
 * An organization's own invoice: the uploaded PDF is the background, and `items` say what the app
 * prints on it and where. All positions are PDF points from the top left of the page.
 *
 * Items about the whole invoice are printed once per form. Items about a session are placed on the
 * first line of the invoice's table and repeat downwards, once per session.
 */

/** Printed once on each form. */
export const PAGE_FIELDS = {
  child_name: { label: "Child's full name", sample: "Sample Child" },
  child_first: { label: "Child's first name", sample: "Sample" },
  child_last: { label: "Child's last name", sample: "Child" },
  child_id: { label: "Child's ID number", sample: "123456789" },
  child_dob: { label: "Child's date of birth", sample: "03/14/2021" },
  site: { label: "Child's site / location", sample: "Little Stars Preschool" },
  mandate: { label: "Mandate (all of it)", sample: "7.5 x 60 min / wk" },
  direct_frequency: { label: "Direct mandate: times a week", sample: "7.5" },
  direct_minutes: { label: "Direct mandate: minutes", sample: "60" },
  indirect_frequency: { label: "Indirect mandate: times a week", sample: "1" },
  indirect_minutes: { label: "Indirect mandate: minutes", sample: "30" },
  teacher_name: { label: "Teacher's name", sample: "Test Teacher" },
  teacher_certification: { label: "Teacher's certification #", sample: "1234567" },
  teacher_title: { label: "Teacher's title", sample: "SEIT" },
  org_name: { label: "Organization name", sample: "Our Organization" },
  org_address: { label: "Organization address", sample: "100 Main St" },
  provider_code: { label: "Preschool / provider code", sample: "C-000" },
  period: { label: "Month or week", sample: "December 2026" },
  period_start: { label: "First day of the period", sample: "12/01/2026" },
  period_end: { label: "Last day of the period", sample: "12/31/2026" },
  print_date: { label: "Date printed", sample: "12/31/2026" },
  sessions_form: { label: "Number of sessions on this form", sample: "10" },
  sessions_total: { label: "Number of sessions in the period", sample: "23" },
  hours_form: { label: "Hours on this form", sample: "10" },
  hours_total: { label: "Hours in the period", sample: "23" },
  direct_hours_total: { label: "Direct hours in the period", sample: "22" },
  indirect_hours_total: { label: "Indirect hours in the period", sample: "1" },
  form_number: { label: "Form number (1 of 3)", sample: "1 of 3" },
  fixed_text: { label: "Your own text", sample: "" },
} as const;

/** Printed for each session, on its own line of the table. */
export const ROW_FIELDS = {
  row_number: { label: "Line number", sample: "1" },
  date: { label: "Session date", sample: "12/01/2026" },
  weekday: { label: "Day of the week", sample: "Tue" },
  start_time: { label: "Start time", sample: "9:00 AM" },
  end_time: { label: "End time", sample: "10:00 AM" },
  minutes: { label: "Length in minutes", sample: "60" },
  hours: { label: "Length in hours", sample: "1" },
  type: { label: "Direct or Indirect", sample: "Direct" },
  direct_mark: { label: "X if direct", sample: "X" },
  indirect_mark: { label: "X if indirect", sample: "X" },
  group_size: { label: "Individual or group size", sample: "Individual" },
  location: { label: "Session location", sample: "Little Stars Preschool" },
  missed_date: { label: "Make-up: date of missed session", sample: "11/24/2026" },
} as const;

export type PageField = keyof typeof PAGE_FIELDS;
export type RowField = keyof typeof ROW_FIELDS;
export type InvoiceField = PageField | RowField;

export const isRowField = (key: string): key is RowField => key in ROW_FIELDS;
export const fieldInfo = (key: InvoiceField): { label: string; sample: string } => (isRowField(key) ? ROW_FIELDS[key] : PAGE_FIELDS[key]);

const FIELD_KEYS = [...Object.keys(PAGE_FIELDS), ...Object.keys(ROW_FIELDS)] as [InvoiceField, ...InvoiceField[]];
const point = z.number().finite().min(-50).max(5000);

export const invoiceItemSchema = z.object({
  id: z.string().min(1).max(40),
  key: z.enum(FIELD_KEYS),
  page: z.number().int().min(0).max(9),
  x: point,
  /** Top of the text */
  y: point,
  /** Text wider than this is printed smaller, then cut off. */
  w: z.number().finite().min(6).max(5000),
  size: z.number().finite().min(5).max(30),
  align: z.enum(["left", "center", "right"]),
  /** Only for `fixed_text` */
  text: z.string().max(200).optional(),
});
export type InvoiceItem = z.infer<typeof invoiceItemSchema>;

export const invoiceRowsSchema = z.object({
  /** Session lines on one form */
  count: z.number().int().min(1).max(100),
  /** Distance from one line to the next */
  pitch: z.number().finite().min(4).max(600),
});
export type InvoiceRows = z.infer<typeof invoiceRowsSchema>;

export const invoiceLayoutInputSchema = z.object({ rows: invoiceRowsSchema, items: z.array(invoiceItemSchema).max(200) });

const boxSchema = z.object({ page: z.number().int(), x: z.number(), y: z.number(), w: z.number(), h: z.number() });
export type InvoiceBox = z.infer<typeof boxSchema>;

export const invoiceLayoutSchema = invoiceLayoutInputSchema.extend({
  pages: z.array(z.object({ w: z.number(), h: z.number() })).min(1),
  /** Where the uploaded PDF had fillable fields; the editor snaps to them. */
  boxes: z.array(boxSchema),
});
export type InvoiceLayout = z.infer<typeof invoiceLayoutSchema>;

/** Height of a printed line, and where its baseline is, for a text size. Shared by the editor and the printed PDF. */
export const itemHeight = (size: number) => size * 1.25;
export const itemBaseline = (size: number) => size * 0.95;

/** Why this layout can't be used yet, or null when it can. */
export function invoiceLayoutProblem(layout: Pick<InvoiceLayout, "items" | "rows" | "pages">): string | null {
  const rowItems = layout.items.filter((i) => isRowField(i.key));
  if (!rowItems.some((i) => i.key === "date")) return "Place at least the session date, so the sessions are listed on the invoice.";
  if (new Set(rowItems.map((i) => i.page)).size > 1) return "Put all of the session items on the same page.";
  if (layout.items.some((i) => i.page >= layout.pages.length)) return "An item is on a page this invoice doesn't have.";
  const last = Math.max(...rowItems.map((i) => i.y + itemHeight(i.size))) + (layout.rows.count - 1) * layout.rows.pitch;
  if (last > layout.pages[rowItems[0]!.page]!.h) return "The last session line runs off the page. Lower the number of lines or the space between them.";
  return null;
}
