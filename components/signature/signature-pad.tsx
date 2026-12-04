"use client";
import * as React from "react";
import { Eraser, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const INK = "#0b1f5c";

export type SignaturePadHandle = {
  isEmpty: () => boolean;
  /** Trimmed PNG data URL with a transparent background, or null if empty. */
  toPng: () => string | null;
  clear: () => void;
};

type Point = { x: number; y: number; p: number };

/** Finger/stylus/mouse signature capture with smooth strokes, undo and clear. */
export const SignaturePad = React.forwardRef<SignaturePadHandle, { className?: string; onChange?: (empty: boolean) => void }>(
  function SignaturePad({ className, onChange }, ref) {
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const strokes = React.useRef<Point[][]>([]);
    const current = React.useRef<Point[] | null>(null);
    const [empty, setEmpty] = React.useState(true);

    const redraw = React.useCallback(() => {
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext("2d")!;
      const dpr = c.width / c.clientWidth || 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.strokeStyle = INK;
      ctx.fillStyle = INK;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const s of [...strokes.current, ...(current.current ? [current.current] : [])]) {
        if (s.length === 1) {
          ctx.beginPath();
          ctx.arc(s[0]!.x, s[0]!.y, 1.4, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        for (let i = 1; i < s.length; i++) {
          const a = s[i - 1]!;
          const b = s[i]!;
          ctx.lineWidth = 1.4 + 1.6 * ((a.p + b.p) / 2);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          // quadratic smoothing through midpoints
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          ctx.quadraticCurveTo(a.x, a.y, mx, my);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }, []);

    // Keep the backing store sharp on any DPR / size.
    React.useEffect(() => {
      const c = canvasRef.current;
      if (!c) return;
      const resize = () => {
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        c.width = Math.round(c.clientWidth * dpr);
        c.height = Math.round(c.clientHeight * dpr);
        redraw();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(c);
      return () => ro.disconnect();
    }, [redraw]);

    const setEmptyState = (v: boolean) => {
      setEmpty(v);
      onChange?.(v);
    };

    const pos = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
      const r = e.currentTarget.getBoundingClientRect();
      const p = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
      return { x: e.clientX - r.left, y: e.clientY - r.top, p };
    };

    const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.currentTarget.setPointerCapture(e.pointerId);
      current.current = [pos(e)];
      redraw();
    };
    const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!current.current) return;
      const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
      const r = e.currentTarget.getBoundingClientRect();
      for (const ev of events) {
        current.current.push({ x: ev.clientX - r.left, y: ev.clientY - r.top, p: ev.pointerType === "pen" ? ev.pressure || 0.5 : 0.5 });
      }
      redraw();
    };
    const onUp = () => {
      if (!current.current) return;
      strokes.current.push(current.current);
      current.current = null;
      redraw();
      setEmptyState(false);
    };

    const clear = React.useCallback(() => {
      strokes.current = [];
      current.current = null;
      redraw();
      setEmptyState(true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [redraw]);

    const undo = () => {
      strokes.current.pop();
      redraw();
      setEmptyState(strokes.current.length === 0);
    };

    React.useImperativeHandle(
      ref,
      () => ({
        isEmpty: () => strokes.current.length === 0,
        clear,
        toPng: () => {
          const c = canvasRef.current;
          if (!c || strokes.current.length === 0) return null;
          return trimCanvasToPng(c);
        },
      }),
      [clear],
    );

    return (
      <div className={cn("flex flex-col gap-2", className)}>
        <div className="relative rounded-lg border-2 border-dashed border-input bg-white">
          <canvas
            ref={canvasRef}
            aria-label="Signature area. Draw your signature with your finger, stylus or mouse."
            role="img"
            className="block h-40 w-full touch-none select-none sm:h-44"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={(e) => e.buttons === 0 && onUp()}
          />
          <div className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-slate-300" />
          <span className="pointer-events-none absolute bottom-3 left-6 text-xs text-slate-400">
            {empty ? "Sign above the line" : " "}
          </span>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={undo} disabled={empty}>
            <Undo2 /> Undo
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={clear} disabled={empty}>
            <Eraser /> Clear
          </Button>
        </div>
      </div>
    );
  },
);

/** Crop to the inked area (plus padding) and export as PNG. */
export function trimCanvasToPng(c: HTMLCanvasElement, pad = 8): string {
  const ctx = c.getContext("2d")!;
  const { width, height } = c;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return c.toDataURL("image/png");
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  // Cap the exported size so the upload stays small.
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const scale = Math.min(1, 900 / w, 300 / h);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(w * scale));
  out.height = Math.max(1, Math.round(h * scale));
  out.getContext("2d")!.drawImage(c, minX, minY, w, h, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

/** Render a typed name in the script font as a signature PNG. */
export async function typedSignatureToPng(name: string): Promise<string> {
  const family = getComputedStyle(document.body).getPropertyValue("--font-script").trim() || "cursive";
  const size = 96;
  try {
    await document.fonts.load(`${size}px ${family}`, name);
  } catch {}
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = `${size}px ${family}`;
  const m = ctx.measureText(name);
  c.width = Math.ceil(m.width + 60);
  c.height = Math.ceil(size * 1.6);
  ctx.font = `${size}px ${family}`;
  ctx.fillStyle = INK;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(name, 30, size * 1.1);
  return trimCanvasToPng(c, 6);
}
