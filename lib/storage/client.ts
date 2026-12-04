"use client";
import { upload } from "@vercel/blob/client";
import type { StorageDriverName } from "./types";

export type ClientUploadPayload = { kind: "document"; childId: string } | { kind: "audio"; sessionId: string };

/** Safe, short file name for storage paths (the original name is kept in the DB). */
export function safeStorageName(name: string, fallbackExt = "") {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, "") : fallbackExt;
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "file";
  return `${base}${ext}`;
}

/**
 * Uploads a file straight from the browser to private storage.
 * Production: Vercel Blob client upload (token from /api/uploads). Dev: local route.
 */
export async function uploadToStorage(opts: {
  driver: StorageDriverName;
  pathname: string;
  file: Blob;
  contentType: string;
  payload: ClientUploadPayload;
  onProgress?: (pct: number) => void;
}): Promise<{ pathname: string }> {
  if (opts.driver === "vercel-blob") {
    const r = await upload(opts.pathname, opts.file, {
      access: "private",
      handleUploadUrl: "/api/uploads",
      clientPayload: JSON.stringify(opts.payload),
      contentType: opts.contentType,
      multipart: opts.file.size > 8 * 1024 * 1024,
      onUploadProgress: (e) => opts.onProgress?.(e.percentage),
    });
    return { pathname: r.pathname };
  }
  const qs = new URLSearchParams({ pathname: opts.pathname, payload: JSON.stringify(opts.payload) });
  const res = await fetch(`/api/uploads/local?${qs}`, {
    method: "PUT",
    headers: { "Content-Type": opts.contentType },
    body: opts.file,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Upload failed (${res.status})`);
  opts.onProgress?.(100);
  return { pathname: json.pathname };
}
