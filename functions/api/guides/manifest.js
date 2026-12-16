// The home screen manifest of one guide (2026-12-16). Made per request so that a buyer's icon opens with their own
// payment id (?s=cs_...); it grants nothing by itself, the file is still checked by download.js.
import { guideOf } from "../../_lib/guides.js";

export function onRequestGet({ request }) {
  const u = new URL(request.url), g = guideOf(u.searchParams.get("g"));
  if (!g) return new Response("Not found", { status: 404 });
  const scope = g.page + "app/", s = u.searchParams.get("s") || "";
  const icon = (file, n, purpose) => ({ src: scope + file, sizes: n + "x" + n, type: "image/png", purpose });
  return new Response(JSON.stringify({
    id: scope, name: g.appName, short_name: g.shortName, description: g.description,
    start_url: scope + (/^cs_(test|live)_[A-Za-z0-9]+$/.test(s) ? "?s=" + s : ""), scope,
    display: "standalone", background_color: "#09090f", theme_color: "#09090f",
    icons: [icon("icon-192.png", 192, "any"), icon("icon-512.png", 512, "any"), icon("icon-maskable-192.png", 192, "maskable"), icon("icon-maskable-512.png", 512, "maskable")],
  }), { headers: { "content-type": "application/manifest+json", "cache-control": "private, no-store" } });
}
