import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { authorizeUpload } from "@/lib/storage/upload-auth";
import { enforceRateLimit, RateLimitError } from "@/lib/rateLimit";

/**
 * Issues short-lived client-upload tokens for the PRIVATE Vercel Blob store.
 * The browser then uploads directly to Blob, so files never pass through a function body.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as HandleUploadBody;
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const user = await apiRequireApproved();
        await enforceRateLimit(`upload:${user.id}`, 60, 60 * 60);
        const rules = await authorizeUpload(user, pathname, clientPayload);
        return {
          ...rules,
          addRandomSuffix: true,
          allowOverwrite: false,
          validUntil: Date.now() + 10 * 60 * 1000,
          tokenPayload: JSON.stringify({ userId: user.id }),
        };
      },
    });
    return Response.json(json);
  } catch (e) {
    if (e instanceof RateLimitError) return Response.json({ error: e.message }, { status: 429 });
    return authErrorResponse(e);
  }
}
