import "server-only";

export const SIGNATURE_MAX_BYTES = 400 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Decode and sanity-check a signature PNG sent as a data URL. Returns null if it isn't a small, valid PNG. */
export function decodeSignaturePng(dataUrl: unknown): Buffer | null {
  if (typeof dataUrl !== "string") return null;
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const buf = Buffer.from(m[1]!, "base64");
  if (buf.length < 100 || buf.length > SIGNATURE_MAX_BYTES) return null;
  if (!PNG_MAGIC.every((b, i) => buf[i] === b)) return null;
  // IHDR width/height (bytes 16..23): reject absurd sizes
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (!width || !height || width > 4000 || height > 2000) return null;
  return buf;
}
