import { randomBytes } from "node:crypto";
import { apiRequireApproved, authErrorResponse } from "@/lib/auth/dal";
import { authorizeUpload } from "@/lib/storage/upload-auth";
import { storage } from "@/lib/storage";

/** Development/test-only stand-in for Vercel Blob client uploads (local disk driver). */
export async function PUT(request: Request) {
  try {
    if (storage().name !== "local") return Response.json({ error: "Not available" }, { status: 404 });
    const user = await apiRequireApproved();
    const url = new URL(request.url);
    const pathname = url.searchParams.get("pathname") ?? "";
    const rules = await authorizeUpload(user, pathname, url.searchParams.get("payload"));
    const contentType = (request.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!rules.allowedContentTypes.includes(contentType)) {
      return Response.json({ error: `File type not allowed (${contentType || "unknown"})` }, { status: 400 });
    }
    const buf = Buffer.from(await request.arrayBuffer());
    if (buf.length > rules.maximumSizeInBytes) return Response.json({ error: "File too large" }, { status: 413 });
    const dot = pathname.lastIndexOf(".");
    const suffix = randomBytes(8).toString("base64url");
    const finalPath = dot > pathname.lastIndexOf("/") ? `${pathname.slice(0, dot)}-${suffix}${pathname.slice(dot)}` : `${pathname}-${suffix}`;
    await storage().put(finalPath, buf, { contentType });
    return Response.json({ pathname: finalPath });
  } catch (e) {
    return authErrorResponse(e);
  }
}
