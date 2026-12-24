"use client";
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatHours } from "@/lib/utils";

const STEP = 0.5;

/** One mandate row: how many a week (typed, or − / + in half steps) × minutes each. */
export function MandateRow({
  title,
  frequencyName,
  minutesName,
  initialFrequency,
  initialMinutes,
  error,
}: {
  title: string;
  frequencyName: string;
  minutesName: string;
  initialFrequency: string;
  initialMinutes: string;
  error?: string;
}) {
  const [frequency, setFrequency] = useState(initialFrequency);
  const [minutes, setMinutes] = useState(initialMinutes);
  const count = Number(frequency) || 0;
  const hours = (count * (Number(minutes) || 0)) / 60;

  const changeFrequency = (next: string) => {
    setFrequency(next);
    // Mandates are usually written in 60-minute units; fill that in, still editable.
    if (Number(next) > 0 && !minutes) setMinutes("60");
  };
  // 7.3 steps to the nearest half: up to 7.5, down to 7.
  const stepUp = () => changeFrequency(String((Math.floor(count / STEP) + 1) * STEP));
  const stepDown = () => changeFrequency(String(Math.max(0, (Math.ceil(count / STEP) - 1) * STEP)));

  return (
    <div role="group" aria-label={`${title} mandate`} className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground" aria-live="polite">
          {formatHours(hours)} a week
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={stepDown} disabled={count <= 0} aria-label={`${title}: half less`}>
          <Minus />
        </Button>
        <Input
          id={frequencyName}
          name={frequencyName}
          inputMode="decimal"
          autoComplete="off"
          value={frequency}
          onChange={(e) => changeFrequency(e.target.value)}
          className="w-14 shrink-0 px-1 text-center"
          aria-label={`${title}: times per week`}
          aria-invalid={!!error}
        />
        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={stepUp} aria-label={`${title}: half more`}>
          <Plus />
        </Button>
        <span className="text-sm text-muted-foreground">x</span>
        <Input
          id={minutesName}
          name={minutesName}
          inputMode="numeric"
          autoComplete="off"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className="w-14 shrink-0 px-1 text-center"
          aria-label={`${title}: minutes each`}
          aria-invalid={!!error}
        />
        <span className="whitespace-nowrap text-sm text-muted-foreground">min / wk</span>
      </div>
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
