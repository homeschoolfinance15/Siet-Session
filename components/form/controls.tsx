"use client";
import * as React from "react";
import { Check, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/* ---------- Field shell: anchor, AI highlight, error ---------- */

export function FieldShell({
  anchor,
  label,
  caption,
  ai,
  onConfirmAi,
  error,
  warning,
  className,
  children,
  labelFor,
}: {
  anchor: string;
  label?: React.ReactNode;
  caption?: React.ReactNode;
  ai?: boolean;
  onConfirmAi?: () => void;
  error?: string;
  warning?: string;
  className?: string;
  children: React.ReactNode;
  labelFor?: string;
}) {
  const LabelTag = labelFor ? "label" : "div";
  return (
    <div
      id={anchor}
      className={cn(
        "relative flex flex-col gap-2 rounded-lg p-2 -m-2 transition-colors",
        ai && "bg-ai-bg ring-1 ring-ai-border",
        error && "bg-destructive/5 ring-1 ring-destructive/40",
        className,
      )}
    >
      {(label || ai) && (
        <div className="flex items-start justify-between gap-2">
          {label ? (
            <LabelTag htmlFor={labelFor} className="text-sm font-medium leading-tight">
              {label}
              {caption && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{caption}</span>}
            </LabelTag>
          ) : (
            <span />
          )}
          {ai && (
            <button
              type="button"
              onClick={onConfirmAi}
              title="Filled by AI. Tap to confirm it's correct."
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ai-border bg-card px-2 py-0.5 text-[11px] font-semibold text-ai-fg hover:bg-ai-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Sparkles className="size-3" /> AI <span className="font-normal">· confirm</span>
            </button>
          )}
        </div>
      )}
      {children}
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
      {!error && warning && <p className="text-xs font-medium text-draft-fg">{warning}</p>}
    </div>
  );
}

/* ---------- Multi-select chips ---------- */

export function ChipMulti<T extends string>({
  options,
  labels,
  value,
  onChange,
  disabled,
  ariaLabel,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  value: T[];
  onChange: (v: T[]) => void;
  disabled?: boolean;
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            role="checkbox"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
              on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-accent",
            )}
          >
            {on && <Check className="size-4" aria-hidden />}
            {labels[o]}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Single choice (segmented); tapping the selected option clears it ---------- */

export function Segmented<T extends string>({
  options,
  labels,
  value,
  onChange,
  disabled,
  ariaLabel,
  allowClear = true,
  size = "md",
}: {
  options: readonly T[];
  labels: Record<T, string>;
  value: T | null;
  onChange: (v: T | null) => void;
  disabled?: boolean;
  ariaLabel: string;
  allowClear?: boolean;
  size?: "md" | "sm";
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const n = (i + (e.key === "ArrowRight" ? 1 : -1) + options.length) % options.length;
    refs.current[n]?.focus();
    onChange(options[n]!);
  };
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((o, i) => {
        const on = value === o;
        return (
          <button
            key={o}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (value == null && i === 0) ? 0 : -1}
            disabled={disabled}
            onKeyDown={(e) => onKey(e, i)}
            onClick={() => onChange(on && allowClear ? null : o)}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-md border px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
              size === "md" ? "min-h-11 py-2" : "min-h-9 py-1.5",
              on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-accent",
            )}
          >
            {on && <Check className="size-4" aria-hidden />}
            {labels[o]}
          </button>
        );
      })}
    </div>
  );
}

const YES_NO = { yes: "Yes", no: "No" } as const;

/** Tri-state Yes/No (null = not answered). */
export function YesNo({
  value,
  onChange,
  ariaLabel,
  disabled,
  allowNull = true,
}: {
  value: boolean | null;
  onChange: (v: boolean | null) => void;
  ariaLabel: string;
  disabled?: boolean;
  allowNull?: boolean;
}) {
  return (
    <Segmented
      options={["yes", "no"] as const}
      labels={YES_NO}
      value={value == null ? null : value ? "yes" : "no"}
      onChange={(v) => onChange(v == null ? (allowNull ? null : false) : v === "yes")}
      ariaLabel={ariaLabel}
      disabled={disabled}
    />
  );
}

/* ---------- Number input that only commits valid values ---------- */

export function NumberField({
  id,
  value,
  onChange,
  min,
  max,
  integer = true,
  className,
  disabled,
  ariaLabel,
  placeholder,
  suffix,
}: {
  id: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min: number;
  max: number;
  integer?: boolean;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  placeholder?: string;
  suffix?: string;
}) {
  const [text, setText] = React.useState(value == null ? "" : String(value));
  const [bad, setBad] = React.useState(false);
  // Follow external value changes (e.g. AI fill) without clobbering what's being typed.
  const [prevValue, setPrevValue] = React.useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setText(Number(text) === value && text !== "" ? text : value == null ? "" : String(value));
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        id={id}
        type="text"
        inputMode={integer ? "numeric" : "decimal"}
        value={text}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={bad}
        placeholder={placeholder}
        onChange={(e) => {
          const t = e.target.value.replace(integer ? /[^\d]/g : /[^\d.]/g, "");
          setText(t);
          if (t === "") {
            setBad(false);
            onChange(null);
            return;
          }
          const n = Number(t);
          const ok = !isNaN(n) && n >= min && n <= max && (!integer || Number.isInteger(n));
          setBad(!ok);
          if (ok) onChange(n);
        }}
        className={cn(
          "h-11 w-20 rounded-md border border-input bg-card px-2 text-center text-base tabular-nums shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive md:text-sm",
          className,
        )}
      />
      {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
      {bad && <span className="sr-only">Enter a number from {min} to {max}</span>}
    </span>
  );
}

/* ---------- Section card in paper-form order ---------- */

export function FormSection({
  id,
  title,
  caption,
  children,
}: {
  id: string;
  title: string;
  caption?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border bg-card shadow-sm">
      <header className="rounded-t-xl border-b bg-secondary/60 px-4 py-2.5">
        <h2 id={`${id}-title`} className="text-sm font-bold tracking-wide text-primary">
          {title}
        </h2>
        {caption && <p className="text-xs italic text-muted-foreground">{caption}</p>}
      </header>
      <div className="flex flex-col gap-5 p-4">{children}</div>
    </section>
  );
}
