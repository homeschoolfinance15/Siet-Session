import "server-only";
import { degrees, EncryptedPDFError, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, rgb, type PDFPage } from "pdf-lib";
import type { InvoiceBox } from "./layout";

export const INVOICE_MAX_PAGES = 5;

/** A problem with the uploaded file that the admin can fix. */
export class InvoiceFileError extends Error {}

type Turn = 0 | 90 | 180 | 270;

const turnOf = (page: PDFPage) => ((((page.getRotation().angle % 360) + 360) % 360) as Turn);

/** The text fields of a fillable page, as boxes from the top left of the page as it is displayed. */
function fieldBoxes(page: PDFPage, index: number): InvoiceBox[] {
  const crop = page.getCropBox();
  const turn = turnOf(page);
  const annots = page.node.Annots();
  const out: InvoiceBox[] = [];
  for (let i = 0; i < (annots?.size() ?? 0); i++) {
    const a = annots!.lookup(i);
    if (!(a instanceof PDFDict) || a.lookup(PDFName.of("Subtype")) !== PDFName.of("Widget")) continue;
    const parent = a.lookup(PDFName.of("Parent"));
    const type = a.lookup(PDFName.of("FT")) ?? (parent instanceof PDFDict ? parent.lookup(PDFName.of("FT")) : undefined);
    const rect = a.lookup(PDFName.of("Rect"));
    if (type !== PDFName.of("Tx") || !(rect instanceof PDFArray) || rect.size() !== 4) continue;
    const n = [0, 1, 2, 3].map((k) => {
      const v = rect.lookup(k);
      return v instanceof PDFNumber ? v.asNumber() : 0;
    }) as [number, number, number, number];
    const [x1, x2] = [Math.min(n[0], n[2]) - crop.x, Math.max(n[0], n[2]) - crop.x];
    const [y1, y2] = [Math.min(n[1], n[3]) - crop.y, Math.max(n[1], n[3]) - crop.y];
    const box = {
      0: { x: x1, y: crop.height - y2, w: x2 - x1, h: y2 - y1 },
      90: { x: y1, y: x1, w: y2 - y1, h: x2 - x1 },
      180: { x: crop.width - x2, y: y1, w: x2 - x1, h: y2 - y1 },
      270: { x: crop.height - y2, y: crop.width - x2, w: y2 - y1, h: x2 - x1 },
    }[turn];
    if (box.w > 4 && box.h > 4) out.push({ page: index, ...box });
  }
  return out;
}

/**
 * Turns an uploaded PDF into a plain background: upright pages that start at 0,0, with fillable
 * fields flattened and scripts and links dropped. Printing on it is then the same for every file.
 */
export async function normalizeInvoicePdf(bytes: Uint8Array): Promise<{ pdf: Uint8Array; pages: { w: number; h: number }[]; boxes: InvoiceBox[] }> {
  let src: PDFDocument;
  try {
    src = await PDFDocument.load(bytes);
  } catch (e) {
    if (e instanceof EncryptedPDFError) throw new InvoiceFileError("This PDF is locked against changes. Open it in Chrome, choose Print, then “Save as PDF”, and upload the new file.");
    throw new InvoiceFileError("This file couldn't be read as a PDF. Open it, choose Print → Save as PDF, and upload the new file.");
  }
  const count = src.getPageCount();
  if (count < 1 || count > INVOICE_MAX_PAGES) throw new InvoiceFileError(`The invoice can have up to ${INVOICE_MAX_PAGES} pages. This file has ${count}.`);

  const boxes = src.getPages().flatMap(fieldBoxes);
  try {
    // Keeps anything already typed in the fields, such as the provider's name.
    src.getForm().flatten();
  } catch (e) {
    console.warn("[invoice] fields not flattened", e);
  }

  const out = await PDFDocument.create();
  const pages: { w: number; h: number }[] = [];
  for (const page of src.getPages()) {
    const crop = page.getCropBox();
    const turn = turnOf(page);
    const sideways = turn === 90 || turn === 270;
    const size = sideways ? { w: crop.height, h: crop.width } : { w: crop.width, h: crop.height };
    const target = out.addPage([size.w, size.h]);
    pages.push(size);
    if (!page.node.Contents()) {
      // A blank page has nothing to embed; give the copy some content, so it can be a background too.
      target.drawRectangle({ x: 0, y: 0, width: size.w, height: size.h, color: rgb(1, 1, 1) });
      continue;
    }
    const background = await out.embedPage(page, { left: crop.x, bottom: crop.y, right: crop.x + crop.width, top: crop.y + crop.height });
    const at = {
      0: { x: 0, y: 0, rotate: degrees(0) },
      90: { x: 0, y: crop.width, rotate: degrees(-90) },
      180: { x: crop.width, y: crop.height, rotate: degrees(180) },
      270: { x: crop.height, y: 0, rotate: degrees(90) },
    }[turn];
    target.drawPage(background, { ...at, width: crop.width, height: crop.height });
  }
  return { pdf: await out.save(), pages, boxes };
}
