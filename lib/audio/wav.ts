/**
 * Browser-side audio helpers. MediaRecorder output (often audio/webm or audio/mp4) is not on
 * Gemini's documented list of audio types, and we can't run ffmpeg on Vercel, so the browser
 * decodes the clips and re-encodes them as 16 kHz mono 16-bit WAV (speech quality, ~1.9 MB/min).
 */

const TARGET_RATE = 16000;

export function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const prefs = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm", "audio/aac"];
  return prefs.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
}

async function decodeToMono16k(blob: Blob): Promise<Float32Array> {
  const buf = await blob.arrayBuffer();
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    const length = Math.max(1, Math.ceil(decoded.duration * TARGET_RATE));
    const offline = new OfflineAudioContext(1, length, TARGET_RATE);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0).slice();
  } finally {
    void ctx.close();
  }
}

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buffer);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/** Joins clips (with a short pause between them) into one WAV ready for Gemini. */
export async function clipsToWav(clips: Blob[]): Promise<Blob> {
  const parts = [];
  for (const c of clips) parts.push(await decodeToMono16k(c));
  const gap = new Float32Array(Math.round(TARGET_RATE * 0.6));
  const total = parts.reduce((n, p) => n + p.length, 0) + gap.length * Math.max(0, parts.length - 1);
  const out = new Float32Array(total);
  let off = 0;
  parts.forEach((p, i) => {
    out.set(p, off);
    off += p.length;
    if (i < parts.length - 1) off += gap.length;
  });
  return encodeWav(out, TARGET_RATE);
}
