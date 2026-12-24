"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, Loader2, Save, Trash2, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { chooseInvoiceAction, saveInvoiceLayoutAction } from "@/lib/actions/org-documents";
import {
  fieldInfo,
  invoiceLayoutProblem,
  isRowField,
  itemBaseline,
  itemHeight,
  PAGE_FIELDS,
  ROW_FIELDS,
  type InvoiceField,
  type InvoiceItem,
  type InvoiceLayout,
} from "@/lib/invoice/layout";
import { cn } from "@/lib/utils";

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max));
const round = (n: number) => Math.round(n * 10) / 10;
const newId = () => Math.random().toString(36).slice(2, 12);

/** Calls `onMove` with how far the pointer has moved until it is released. */
function trackPointer(e: React.PointerEvent, onMove: (dx: number, dy: number) => void) {
  e.preventDefault();
  e.stopPropagation();
  const { clientX, clientY } = e;
  const move = (ev: PointerEvent) => onMove(ev.clientX - clientX, ev.clientY - clientY);
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
}

/** The pages of the uploaded PDF as pictures, drawn by the browser. */
function usePdfPages(url: string) {
  const [pages, setPages] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [pdfjs, res] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), fetch(url)]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const worker = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
      try {
        pdfjs.GlobalWorkerOptions.workerPort = worker;
        const doc = await pdfjs.getDocument({ data: await res.arrayBuffer() }).promise;
        const out: string[] = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          out.push(canvas.toDataURL("image/png"));
        }
        if (!cancelled) setPages(out);
      } finally {
        worker.terminate();
      }
    })().catch((e) => {
      console.error("[invoice] can't show the PDF", e);
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);
  return { pages, failed };
}

export function InvoiceEditor({ id, initialName, initialLayout, inUse }: { id: string; initialName: string; initialLayout: InvoiceLayout; inUse: boolean }) {
  const router = useRouter();
  const { pages, boxes } = initialLayout;
  const [name, setName] = useState(initialName);
  const [items, setItems] = useState(initialLayout.items);
  const [rows, setRows] = useState(initialLayout.rows);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The item that the next click on the invoice places */
  const [placing, setPlacing] = useState<InvoiceField | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const pdf = usePdfPages(`/api/files/org-documents/${id}`);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = useCallback((itemId: string, change: (i: InvoiceItem) => Partial<InvoiceItem>) => {
    setDirty(true);
    setItems((all) => all.map((i) => (i.id === itemId ? { ...i, ...change(i) } : i)));
  }, []);
  const remove = (itemId: string) => {
    setDirty(true);
    setItems((all) => all.filter((i) => i.id !== itemId));
    setSelectedId(null);
  };
  const changeRows = (change: Partial<typeof rows>) => {
    setDirty(true);
    setRows((r) => ({ ...r, ...change }));
  };

  const place = (page: number, x: number, y: number) => {
    if (!placing) return setSelectedId(null);
    const row = isRowField(placing);
    const others = items.filter((i) => i.page === page && isRowField(i.key) === row);
    let size = others.at(-1)?.size ?? 9;
    const size0 = size;
    const { label, sample } = fieldInfo(placing);
    let w = Math.max(24, (sample || label).length * size * 0.56 + 6);
    let top = y - itemHeight(size) / 2;
    const box = boxes.find((b) => b.page === page && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (box) {
      // The PDF has a fillable field here: use its exact place.
      size = clamp(Math.floor((box.h / 1.25) * 2) / 2, 5, size0);
      x = box.x + 1.5;
      w = box.w - 3;
      top = box.y + (box.h - itemHeight(size)) / 2;
    } else {
      // Line up with an item that is already on about the same line.
      top = others.find((i) => Math.abs(i.y - top) < 5)?.y ?? top;
    }
    const p = pages[page]!;
    x = clamp(x, 0, p.w - 12);
    const item: InvoiceItem = {
      id: newId(),
      key: placing,
      page,
      x: round(x),
      y: round(clamp(top, 0, p.h - itemHeight(size))),
      w: round(clamp(w, 8, p.w - x)),
      size,
      align: "left",
      ...(placing === "fixed_text" ? { text: "Text" } : {}),
    };
    setDirty(true);
    setItems((all) => [...all, item]);
    setSelectedId(item.id);
    setPlacing(null);
  };

  const save = async () => {
    const r = await saveInvoiceLayoutAction(id, { name, layout: { items, rows } });
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    setDirty(false);
    return true;
  };
  const onSave = () =>
    start(async () => {
      if (await save()) toast.success("Invoice saved");
    });
  const onPreview = () => {
    // Opened before saving, because browsers only allow a new tab right after a click.
    const tab = window.open("", "_blank");
    start(async () => {
      if (await save()) {
        if (tab) tab.location.href = `/api/admin/invoices/${id}/preview`;
        else toast.error("Your browser blocked the preview. Allow pop-ups for this site and try again.");
      } else tab?.close();
    });
  };
  const onUse = () =>
    start(async () => {
      if (!(await save())) return;
      const r = await chooseInvoiceAction(id);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Teachers now print ${name}`);
      router.push("/admin/settings/invoice");
      router.refresh();
    });

  const selected = items.find((i) => i.id === selectedId) ?? null;
  const rowItems = items.filter((i) => isRowField(i.key));
  const problem = invoiceLayoutProblem({ items, rows, pages });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 lg:sticky lg:top-[6.75rem] lg:z-30 lg:shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field id="invoice-item" label="Add an item" className="flex-1">
            <NativeSelect
              id="invoice-item"
              value={placing ?? ""}
              onChange={(e) => {
                setPlacing((e.target.value || null) as InvoiceField | null);
                setSelectedId(null);
              }}
            >
              <option value="">Choose what to print…</option>
              <optgroup label="For each session (place on the first line of the table)">
                {Object.entries(ROW_FIELDS).map(([k, f]) => (
                  <option key={k} value={k}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Once on the invoice">
                {Object.entries(PAGE_FIELDS).map(([k, f]) => (
                  <option key={k} value={k}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
            </NativeSelect>
          </Field>
          <Field id="invoice-name" label="Invoice name" className="flex-1">
            <Input
              id="invoice-name"
              value={name}
              maxLength={120}
              onChange={(e) => {
                setDirty(true);
                setName(e.target.value);
              }}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={pending} onClick={onPreview}>
              <Eye /> Preview
            </Button>
            <Button variant={inUse ? "default" : "outline"} disabled={pending || !dirty} onClick={onSave}>
              {pending ? <Loader2 className="animate-spin" /> : <Save />} Save
            </Button>
            {!inUse && (
              <Button disabled={pending || !!problem} onClick={onUse}>
                Use this invoice
              </Button>
            )}
          </div>
        </div>

        {placing ? (
          <div role="status" className="flex items-center gap-2 rounded-md bg-accent px-3 py-2 text-sm">
            <span className="flex-1">
              Click on the invoice where <strong>{fieldInfo(placing).label}</strong> starts{isRowField(placing) && ", on the first line of the table"}.
            </span>
            <Button size="sm" variant="ghost" onClick={() => setPlacing(null)}>
              <X /> Cancel
            </Button>
          </div>
        ) : selected ? (
          <ItemPanel key={selected.id} item={selected} onChange={(c) => update(selected.id, () => c)} onRemove={() => remove(selected.id)} />
        ) : (
          problem && <p className="text-sm text-muted-foreground">{problem}</p>
        )}

        {rowItems.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 border-t pt-3">
            <NumberField id="rows-count" label="Session lines on the page" value={rows.count} min={1} max={100} step={1} onChange={(count) => changeRows({ count: Math.round(count) })} />
            <NumberField id="rows-pitch" label="Space between lines" value={rows.pitch} min={4} max={600} step={0.1} onChange={(pitch) => changeRows({ pitch })} />
            <p className="flex-1 basis-56 text-xs text-muted-foreground">
              Set the number of lines, then drag the marked last line until it sits on the last line of your table. The lines in between follow.
            </p>
          </div>
        )}
      </div>

      {pdf.failed && <Alert variant="destructive">The invoice couldn&apos;t be shown. Reload the page, or upload the file again.</Alert>}
      {pages.map((p, index) => (
        <InvoicePage
          key={index}
          index={index}
          total={pages.length}
          page={p}
          picture={pdf.pages?.[index] ?? null}
          items={items.filter((i) => i.page === index)}
          boxes={placing ? boxes.filter((b) => b.page === index) : []}
          rows={rows}
          placing={!!placing}
          selectedId={selectedId}
          onPlace={(x, y) => place(index, x, y)}
          onSelect={setSelectedId}
          onUpdate={update}
          onRemove={remove}
          onPitch={(pitch) => changeRows({ pitch })}
        />
      ))}
    </div>
  );
}

function NumberField({ id, label, value, min, max, step, onChange }: { id: string; label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void }) {
  // Typing goes through values that aren't valid yet, so what is shown is kept apart from the value in use.
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Field id={id} label={label}>
      <Input
        id={id}
        type="number"
        className="w-28"
        min={min}
        max={max}
        step={step}
        value={typed ?? String(round(value))}
        onChange={(e) => {
          setTyped(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => setTyped(null)}
      />
    </Field>
  );
}

function ItemPanel({ item, onChange, onRemove }: { item: InvoiceItem; onChange: (c: Partial<InvoiceItem>) => void; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="basis-full text-sm">
        <strong>{fieldInfo(item.key).label}</strong> <Badge variant="muted">{isRowField(item.key) ? "Each session" : "Once"}</Badge>
      </div>
      {item.key === "fixed_text" && (
        <Field id="item-text" label="Text" className="flex-1 basis-48">
          <Input id="item-text" value={item.text ?? ""} maxLength={200} onChange={(e) => onChange({ text: e.target.value })} />
        </Field>
      )}
      <NumberField id="item-size" label="Text size" value={item.size} min={5} max={30} step={0.5} onChange={(size) => onChange({ size })} />
      <NumberField id="item-width" label="Width" value={item.w} min={6} max={2000} step={1} onChange={(w) => onChange({ w })} />
      <Field id="item-align" label="Line up">
        <NativeSelect id="item-align" className="w-28" value={item.align} onChange={(e) => onChange({ align: e.target.value as InvoiceItem["align"] })}>
          <option value="left">Left</option>
          <option value="center">Center</option>
          <option value="right">Right</option>
        </NativeSelect>
      </Field>
      <Button variant="ghost" className="text-destructive" onClick={onRemove}>
        <Trash2 /> Remove
      </Button>
    </div>
  );
}

function InvoicePage({
  index,
  total,
  page,
  picture,
  items,
  boxes,
  rows,
  placing,
  selectedId,
  onPlace,
  onSelect,
  onUpdate,
  onRemove,
  onPitch,
}: {
  index: number;
  total: number;
  page: { w: number; h: number };
  picture: string | null;
  items: InvoiceItem[];
  boxes: InvoiceLayout["boxes"];
  rows: InvoiceLayout["rows"];
  placing: boolean;
  selectedId: string | null;
  onPlace: (x: number, y: number) => void;
  onSelect: (id: string) => void;
  onUpdate: (id: string, change: (i: InvoiceItem) => Partial<InvoiceItem>) => void;
  onRemove: (id: string) => void;
  onPitch: (pitch: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = width / page.w;
  const rowItems = items.filter((i) => isRowField(i.key));
  const rowTop = Math.min(...rowItems.map((i) => i.y));
  const rowLeft = Math.min(...rowItems.map((i) => i.x));
  const rowRight = Math.max(...rowItems.map((i) => i.x + i.w));
  const rowBottom = Math.max(...rowItems.map((i) => i.y + itemHeight(i.size)));

  const box = (x: number, y: number, w: number, h: number) => ({ left: x * scale, top: y * scale, width: w * scale, height: h * scale });
  const textStyle = (i: InvoiceItem) => ({
    fontSize: i.size * scale,
    lineHeight: `${itemHeight(i.size) * scale}px`,
    textAlign: i.align,
    fontFamily: "Arial, Helvetica, sans-serif",
    // The browser centers text on its line; the PDF puts the baseline at itemBaseline().
    paddingTop: Math.max(0, (itemBaseline(i.size) - i.size * 0.98) * scale),
  });
  const shown = (i: InvoiceItem) => (i.key === "fixed_text" ? i.text || "Text" : fieldInfo(i.key).sample);

  return (
    <div className="overflow-x-auto">
      {total > 1 && (
        <p className="mb-1 text-xs text-muted-foreground">
          Page {index + 1} of {total}
        </p>
      )}
      {/* On a phone the page scrolls sideways, so the text stays large enough to aim at. */}
      <div
        ref={ref}
        data-testid={`invoice-page-${index}`}
        className={cn("relative min-w-[640px] touch-manipulation overflow-hidden rounded-md border bg-white shadow-sm", placing && "cursor-crosshair")}
        style={{ aspectRatio: `${page.w} / ${page.h}` }}
        onClick={(e) => {
          const r = ref.current!.getBoundingClientRect();
          onPlace((e.clientX - r.left - 1) / scale, (e.clientY - r.top - 1) / scale);
        }}
      >
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt={`Your invoice, page ${index + 1}`} className="pointer-events-none absolute inset-0 size-full select-none" draggable={false} />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
            <Loader2 className="size-6 animate-spin" aria-label="Loading" />
          </div>
        )}
        {boxes.map((b, i) => (
          <div key={i} className="pointer-events-none absolute border border-dashed border-ai-border bg-ai-bg/40" style={box(b.x, b.y, b.w, b.h)} />
        ))}

        {rowItems.map((i) =>
          Array.from({ length: rows.count - 1 }, (_, n) => (
            <div
              key={`${i.id}-${n}`}
              aria-hidden
              className="pointer-events-none absolute overflow-hidden whitespace-nowrap bg-primary/5 text-primary/40"
              style={{ ...box(i.x, i.y + (n + 1) * rows.pitch, i.w, itemHeight(i.size)), ...textStyle(i) }}
            >
              {shown(i)}
            </div>
          )),
        )}
        {rowItems.length > 0 && rows.count > 1 && !placing && (
          <div
            data-testid="last-line"
            className="absolute cursor-ns-resize touch-none border-2 border-dashed border-draft"
            style={box(rowLeft - 2, rowTop + (rows.count - 1) * rows.pitch - 1, rowRight - rowLeft + 4, rowBottom - rowTop + 2)}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => trackPointer(e, (_, dy) => onPitch(clamp(rows.pitch + dy / scale / (rows.count - 1), 4, 600)))}
          >
            <span className="absolute -top-5 right-0 rounded bg-draft-bg px-1.5 text-[11px] font-medium leading-5 text-draft-fg">Last line: drag to fit</span>
          </div>
        )}

        {items.map((i) => (
          <div
            key={i.id}
            role="button"
            tabIndex={0}
            aria-label={`${fieldInfo(i.key).label}. Arrow keys move it, Delete removes it.`}
            aria-pressed={i.id === selectedId}
            className={cn(
              "absolute cursor-move touch-none select-none whitespace-nowrap bg-primary/10 text-primary outline-1 outline-primary/40 focus-visible:outline-2 focus-visible:outline-ring",
              i.id === selectedId && "z-10 bg-primary/20 outline-2 outline-primary",
              placing && "pointer-events-none",
            )}
            style={{ ...box(i.x, i.y, i.w, itemHeight(i.size)), ...textStyle(i) }}
            onClick={(e) => e.stopPropagation()}
            onFocus={() => onSelect(i.id)}
            onPointerDown={(e) => {
              e.currentTarget.focus();
              onSelect(i.id);
              trackPointer(e, (dx, dy) =>
                onUpdate(i.id, () => ({
                  x: round(clamp(i.x + dx / scale, 0, page.w - 6)),
                  y: round(clamp(i.y + dy / scale, 0, page.h - itemHeight(i.size))),
                })),
              );
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 10 : 1;
              const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
              if (by) {
                e.preventDefault();
                onUpdate(i.id, (c) => ({ x: round(clamp(c.x + by[0]!, 0, page.w - 6)), y: round(clamp(c.y + by[1]!, 0, page.h - itemHeight(c.size))) }));
              } else if (e.key === "Delete" || e.key === "Backspace") {
                e.preventDefault();
                onRemove(i.id);
              }
            }}
          >
            <span className="block overflow-hidden">{shown(i)}</span>
            {i.id === selectedId && (
              <span
                className="absolute -right-1.5 top-0 h-full w-3 cursor-ew-resize touch-none rounded-sm bg-primary"
                aria-hidden
                onPointerDown={(e) => trackPointer(e, (dx) => onUpdate(i.id, () => ({ w: round(clamp(i.w + dx / scale, 8, page.w - i.x)) })))}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
