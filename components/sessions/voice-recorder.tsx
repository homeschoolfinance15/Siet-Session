"use client";
import * as React from "react";
import { Loader2, Mic, Pause, Play, RotateCcw, Square, Trash2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { pickRecorderMimeType } from "@/lib/audio/wav";
import { cn } from "@/lib/utils";

export type Clip = { id: string; blob: Blob; url: string; seconds: number };

const MAX_TOTAL_SECONDS = 10 * 60;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function VoiceRecorder({
  clips,
  setClips,
  onTranscribe,
  busy,
}: {
  clips: Clip[];
  setClips: React.Dispatch<React.SetStateAction<Clip[]>>;
  onTranscribe: () => void;
  busy: string | null;
}) {
  const [state, setState] = React.useState<"idle" | "recording" | "paused">("idle");
  const [elapsed, setElapsed] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const rec = React.useRef<MediaRecorder | null>(null);
  const chunks = React.useRef<Blob[]>([]);
  const tick = React.useRef<number | null>(null);
  const startedAt = React.useRef(0);
  const acc = React.useRef(0);
  const stream = React.useRef<MediaStream | null>(null);
  const supported = typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  const totalSeconds = clips.reduce((n, c) => n + c.seconds, 0);

  React.useEffect(
    () => () => {
      stream.current?.getTracks().forEach((t) => t.stop());
      if (tick.current) window.clearInterval(tick.current);
    },
    [],
  );

  const startTick = () => {
    startedAt.current = Date.now();
    tick.current = window.setInterval(() => {
      const s = acc.current + (Date.now() - startedAt.current) / 1000;
      setElapsed(s);
      if (totalSeconds + s >= MAX_TOTAL_SECONDS) stop();
    }, 250);
  };
  const stopTick = () => {
    if (tick.current) window.clearInterval(tick.current);
    acc.current += (Date.now() - startedAt.current) / 1000;
  };

  async function start() {
    setError(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError("Microphone access was blocked. Allow the microphone for this site in your browser settings, or type instead.");
      return;
    }
    const mimeType = pickRecorderMimeType();
    const r = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined);
    chunks.current = [];
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      const blob = new Blob(chunks.current, { type: r.mimeType || mimeType || "audio/webm" });
      const seconds = acc.current;
      stream.current?.getTracks().forEach((t) => t.stop());
      if (blob.size > 0 && seconds >= 0.5) {
        setClips((c) => [...c, { id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), seconds }]);
      }
      setElapsed(0);
      acc.current = 0;
    };
    r.start(1000);
    rec.current = r;
    acc.current = 0;
    setState("recording");
    startTick();
  }
  function pause() {
    rec.current?.pause();
    stopTick();
    setState("paused");
  }
  function resume() {
    rec.current?.resume();
    setState("recording");
    startTick();
  }
  function stop() {
    if (!rec.current) return;
    if (state === "recording") stopTick();
    if (rec.current.state !== "inactive") rec.current.stop();
    rec.current = null;
    setState("idle");
  }

  if (!supported) {
    return <Alert variant="warning">Voice recording isn&apos;t supported in this browser. Please type your description instead.</Alert>;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <Alert variant="destructive">{error}</Alert>}
      <div className="flex flex-col items-center gap-3 rounded-xl border bg-muted/40 p-5">
        <div className={cn("font-mono text-3xl tabular-nums", state === "recording" && "text-destructive")} aria-live="off">
          {fmt(elapsed)}
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {state === "recording" ? "Recording… describe what you did and how the child did." : state === "paused" ? "Paused" : clips.length ? "Record another clip to add more." : "Tap to start recording."}
        </p>
        {state === "idle" ? (
          <button
            type="button"
            onClick={start}
            disabled={!!busy || totalSeconds >= MAX_TOTAL_SECONDS}
            className="flex size-20 items-center justify-center rounded-full bg-destructive text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-destructive/40 disabled:opacity-50"
            aria-label={clips.length ? "Record another clip" : "Start recording"}
          >
            <Mic className="size-9" />
          </button>
        ) : (
          <div className="flex items-center gap-3">
            {state === "recording" ? (
              <Button variant="outline" size="lg" onClick={pause}>
                <Pause /> Pause
              </Button>
            ) : (
              <Button variant="outline" size="lg" onClick={resume}>
                <Play /> Resume
              </Button>
            )}
            <Button variant="destructive" size="lg" onClick={stop}>
              <Square /> Stop
            </Button>
          </div>
        )}
      </div>

      {clips.length > 0 && (
        <ul className="flex flex-col gap-2">
          {clips.map((c, i) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2">
              <span className="w-16 text-sm font-medium">Clip {i + 1}</span>
              <audio src={c.url} controls preload="metadata" className="h-10 min-w-0 flex-1" />
              <span className="text-xs tabular-nums text-muted-foreground">{fmt(c.seconds)}</span>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete clip ${i + 1}`}
                disabled={!!busy || state !== "idle"}
                onClick={() => {
                  URL.revokeObjectURL(c.url);
                  setClips((cs) => cs.filter((x) => x.id !== c.id));
                }}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {clips.length > 0 && state === "idle" && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={onTranscribe} disabled={!!busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Wand2 />}
            {busy ?? `Transcribe ${clips.length > 1 ? `${clips.length} clips` : "recording"}`}
          </Button>
          <Button
            variant="ghost"
            disabled={!!busy}
            onClick={() => {
              clips.forEach((c) => URL.revokeObjectURL(c.url));
              setClips([]);
            }}
          >
            <RotateCcw /> Re-record
          </Button>
        </div>
      )}
    </div>
  );
}
