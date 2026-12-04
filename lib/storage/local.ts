import "server-only";
import { promises as fs, createReadStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { StorageDriver } from "./types";

/**
 * Local filesystem driver for development and tests only.
 * Files live under LOCAL_STORAGE_DIR (default ./.data/storage). Never used on Vercel.
 */
const ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.LOCAL_STORAGE_DIR || ".data/storage");

function resolveKey(key: string) {
  const p = path.resolve(/*turbopackIgnore: true*/ ROOT, key);
  if (!p.startsWith(ROOT + path.sep)) throw new Error("Invalid storage key");
  return p;
}

export const localDriver: StorageDriver = {
  name: "local",
  async put(key, body, { contentType }) {
    const p = resolveKey(key);
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(p), { recursive: true });
    await fs.writeFile(/*turbopackIgnore: true*/ p, body);
    await fs.writeFile(/*turbopackIgnore: true*/ p + ".meta.json", JSON.stringify({ contentType }));
  },
  async head(key) {
    const p = resolveKey(key);
    try {
      const st = await fs.stat(/*turbopackIgnore: true*/ p);
      let contentType = "application/octet-stream";
      try {
        contentType = JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ p + ".meta.json", "utf8")).contentType ?? contentType;
      } catch {}
      return { size: st.size, contentType };
    } catch {
      return null;
    }
  },
  async get(key) {
    const info = await this.head(key);
    if (!info) return null;
    const stream = Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ resolveKey(key))) as unknown as ReadableStream<Uint8Array>;
    return { stream, ...info };
  },
  async delete(keys) {
    for (const k of Array.isArray(keys) ? keys : [keys]) {
      const p = resolveKey(k);
      await fs.rm(/*turbopackIgnore: true*/ p, { force: true });
      await fs.rm(/*turbopackIgnore: true*/ p + ".meta.json", { force: true });
    }
  },
  async presignedGetUrl() {
    return null;
  },
};
