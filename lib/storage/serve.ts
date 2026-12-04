import "server-only";
import { storage, contentDisposition } from "./index";

const STREAM_MAX_BYTES = 4 * 1024 * 1024; // stay under the serverless response limit

/**
 * Serves a private stored file to an already-authorized caller:
 * small files are streamed with exact headers; large ones redirect to a short-lived presigned URL.
 */
export async function serveStoredFile(
  key: string,
  opts: { fileName: string; contentType?: string; disposition: "inline" | "attachment" },
): Promise<Response> {
  const st = storage();
  const info = await st.head(key);
  if (!info) return new Response("Not found", { status: 404 });
  if (info.size > STREAM_MAX_BYTES) {
    const url = await st.presignedGetUrl(key, 300);
    if (url) {
      const u = new URL(url);
      if (opts.disposition === "attachment") u.searchParams.set("download", "1");
      return new Response(null, { status: 302, headers: { Location: u.toString(), "Cache-Control": "no-store" } });
    }
  }
  const obj = await st.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.stream, {
    headers: {
      "Content-Type": opts.contentType || obj.contentType || "application/octet-stream",
      "Content-Length": String(obj.size),
      "Content-Disposition": contentDisposition(opts.disposition, opts.fileName),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Uploaded files are untrusted: never let them run script in our origin.
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    },
  });
}
