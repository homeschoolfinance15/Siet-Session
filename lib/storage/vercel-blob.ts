import "server-only";
import { del, get, head, issueSignedToken, presignUrl, put, BlobNotFoundError } from "@vercel/blob";
import type { StorageDriver } from "./types";

/** Vercel Blob, PRIVATE store. Keys are blob pathnames; no public URLs are ever stored. */
export const vercelBlobDriver: StorageDriver = {
  name: "vercel-blob",
  async put(key, body, { contentType }) {
    await put(key, Buffer.from(body), {
      access: "private",
      contentType,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
  },
  async head(key) {
    try {
      const h = await head(key);
      return { size: h.size, contentType: h.contentType };
    } catch (e) {
      if (e instanceof BlobNotFoundError) return null;
      throw e;
    }
  },
  async get(key) {
    const r = await get(key, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return { stream: r.stream, size: r.blob.size, contentType: r.blob.contentType };
  },
  async delete(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    if (list.length) await del(list);
  },
  async presignedGetUrl(key, ttlSec) {
    const validUntil = Date.now() + ttlSec * 1000;
    const token = await issueSignedToken({ pathname: key, operations: ["get"], validUntil });
    const { presignedUrl } = await presignUrl(token, { operation: "get", pathname: key, validUntil, access: "private" });
    return presignedUrl;
  },
};
