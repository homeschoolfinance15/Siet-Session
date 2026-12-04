import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { storage } from "@/lib/storage";

/** The signed-in user's own saved default signature (never anyone else's). */
export async function GET() {
  try {
    const user = await apiRequireApproved();
    if (!user.defaultSignatureKey) return new Response("Not found", { status: 404 });
    const obj = await storage().get(user.defaultSignatureKey);
    if (!obj) return new Response("Not found", { status: 404 });
    return new Response(obj.stream, {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return authErrorResponse(e);
  }
}
