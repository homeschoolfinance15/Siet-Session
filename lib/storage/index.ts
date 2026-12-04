import "server-only";
import type { StorageDriver } from "./types";
import { localDriver } from "./local";
import { vercelBlobDriver } from "./vercel-blob";

export * from "./types";

/** Chooses the storage driver: Vercel Blob when a token is configured, local disk otherwise (dev/test). */
export function storage(): StorageDriver {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return vercelBlobDriver;
  if (process.env.VERCEL) {
    throw new Error("Blob storage is not configured. Connect a private Vercel Blob store to this project.");
  }
  return localDriver;
}

export function storageDriverName() {
  return storage().name;
}

export async function readAll(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Inline-safe Content-Disposition with RFC 5987 filename*. */
export function contentDisposition(type: "inline" | "attachment", fileName: string) {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
