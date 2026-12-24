export type StorageDriverName = "vercel-blob" | "local";

/** Shown when no file storage is connected (e.g. no Vercel Blob store on this deployment). */
export const STORAGE_MESSAGE =
  "File storage isn't set up yet, so files can't be saved. Ask your admin to connect a private Vercel Blob store (Vercel → Storage → Blob).";

export type StoredObjectInfo = { size: number; contentType: string };

export interface StorageDriver {
  name: StorageDriverName;
  put(key: string, body: Uint8Array | Buffer, opts: { contentType: string }): Promise<void>;
  /** Returns null if missing. */
  get(key: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number; contentType: string } | null>;
  head(key: string): Promise<StoredObjectInfo | null>;
  delete(keys: string | string[]): Promise<void>;
  /** Short-lived URL for direct reads, or null when the driver can't presign (then stream). */
  presignedGetUrl(key: string, ttlSec: number): Promise<string | null>;
}

/** Shared pathname conventions (also used for authorization of client uploads). */
export const storagePaths = {
  documentPrefix: (childId: string) => `children/${childId}/documents/`,
  responsibilityFormPrefix: (userId: string) => `users/${userId}/responsibility-forms/`,
  audioPrefix: (childId: string, sessionId: string) => `children/${childId}/sessions/${sessionId}/audio/`,
  sessionFolder: (childId: string, sessionDateISO: string, startTime: string, sessionId: string) =>
    `children/${childId}/sessions/${sessionDateISO}_${startTime.replace(":", "")}_${sessionId}`,
  signatureForSession: (folder: string, version: number) => `${folder}/signature_v${version}.png`,
  pdfForSession: (folder: string, version: number) => `${folder}/note_v${version}.pdf`,
  /** Files the organization uploads in Settings (blank forms, its invoice) */
  orgDocumentPrefix: "organization/documents/",
  defaultSignature: (userId: string) => `users/${userId}/default-signature-${Date.now()}.png`,
};

export const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024;
export const AUDIO_MAX_BYTES = 60 * 1024 * 1024;

export const DOCUMENT_CONTENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

/** Signed forms are scans or photos of paper, so no Word files. */
export const SIGNED_FORM_CONTENT_TYPES = DOCUMENT_CONTENT_TYPES.filter((t) => t === "application/pdf" || t.startsWith("image/"));

/** Audio formats accepted by the Gemini API (the client converts anything else to WAV). */
export const GEMINI_AUDIO_TYPES = [
  "audio/wav",
  "audio/x-wav",
  "audio/mp3",
  "audio/mpeg",
  "audio/aiff",
  "audio/aac",
  "audio/ogg",
  "audio/flac",
];
