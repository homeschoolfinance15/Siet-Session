import { handleUploadPresigned, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { issueSignedToken } from "@vercel/blob";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { authorizeUpload } from "@/lib/storage/upload-auth";
import { enforceRateLimit, RateLimitError } from "@/lib/rateLimit";

/**
 * Issues short-lived presigned upload URLs for the PRIVATE Vercel Blob store.
 * The browser then uploads directly to Blob, so files never pass through a function body.
 *
 * Presigned uploads work whether the store is connected with OIDC (BLOB_STORE_ID, the current
 * Vercel default) or with a BLOB_READ_WRITE_TOKEN; the older client-token flow needs the latter.
 * No upload-completed callbacks are used: the app registers each file itself after upload.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as HandleUploadPresignedBody | null;
    if (body?.type !== "blob.generate-presigned-url") {
      return Response.json({ error: "Unsupported upload request" }, { status: 400 });
    }
    const json = await handleUploadPresigned({
      body,
      request,
      // Only used to verify upload-completed callbacks, which this app never requests.
      webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY || "unused",
      getSignedToken: async (pathname, clientPayload) => {
        const user = await apiRequireApproved();
        await enforceRateLimit(`upload:${user.id}`, 60, 60 * 60);
        const rules = await authorizeUpload(user, pathname, clientPayload);
        const validUntil = Date.now() + 10 * 60 * 1000;
        const token = await issueSignedToken({ pathname, operations: ["put"], validUntil, ...rules });
        return { token, urlOptions: { validUntil, ...rules, addRandomSuffix: true, allowOverwrite: false } };
      },
    });
    return Response.json(json);
  } catch (e) {
    if (e instanceof RateLimitError) return Response.json({ error: e.message }, { status: 429 });
    if (e instanceof Error && e.message.startsWith("Vercel Blob:")) {
      console.error("[uploads] Blob error:", e.message);
      return Response.json({ error: e.message }, { status: 500 });
    }
    return authErrorResponse(e);
  }
}
