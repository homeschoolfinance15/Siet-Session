import { getOrgLogo } from "@/lib/org";

/** The organization's logo. Public, because the sign-in page shows it. */
export async function GET() {
  const logo = await getOrgLogo();
  if (!logo) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(logo), {
    headers: {
      "Content-Type": "image/png",
      // The address changes with the logo (?v=), so it can be kept for long.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
