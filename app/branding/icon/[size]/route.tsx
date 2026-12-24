import { ImageResponse } from "next/og";
import { getOrg, getOrgLogo } from "@/lib/org";
import { DEFAULT_BRAND_COLOR } from "@/lib/org-defaults";

const SIZES = [48, 180, 192, 512];

/** App icon for the browser tab and the phone's home screen: the logo on white, or the app's initials. */
export async function GET(req: Request, ctx: { params: Promise<{ size: string }> }) {
  const size = Number((await ctx.params).size);
  if (!SIZES.includes(size)) return new Response("Not found", { status: 404 });
  const [org, logo] = await Promise.all([getOrg(), getOrgLogo()]);
  // Phones crop "maskable" icons to a circle, so the logo needs more room around it.
  const inner = Math.round(size * (new URL(req.url).searchParams.get("maskable") === "1" ? 0.62 : 0.88));
  const initials = org.appName
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: logo ? "#ffffff" : (org.brandColor ?? DEFAULT_BRAND_COLOR) }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="" src={`data:image/png;base64,${Buffer.from(logo).toString("base64")}`} width={inner} height={inner} style={{ objectFit: "contain" }} />
        ) : (
          <div style={{ color: "#ffffff", fontSize: size * 0.42 }}>{initials}</div>
        )}
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
  );
}
