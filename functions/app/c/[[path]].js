// Custom maps (Pro), step C3: a member's finished custom map at /app/c/<id>/..., read from R2 "custom/<id>/..." (pipeline/custom_build.py).
// Only the member who made it (and the owner) can open it. It stays theirs to keep after cancelling (decision Q6), so this checks
// who made the map, not whether the membership is still active. Never indexed by search engines.
// 2026-11-30 (C6): also map.kmz / map.gpx (the member's copy) and offline.json, made from the map's own data; the map's menu
// gets the download buttons and the "made with AI" note as the page is served, so earlier maps have them too.
import { who } from "../../_lib/auth.js";
import { kml, kmz, gpx, offline } from "../../_lib/custom_files.js";

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", json: "application/json", jpg: "image/jpeg",
  jpeg: "image/jpeg", png: "image/png", webp: "image/webp", css: "text/css" };

const MENU = (id, own) => `<style>#mGate{display:none!important}#xdKeep a{text-decoration:none;color:inherit}</style>
<script>(function(){var m=document.getElementById("menu");if(!m||document.getElementById("xdKeep"))return;var d=document.createElement("div");d.id="xdKeep";
d.innerHTML='${own ? `<a class="mrow" href="/personal/photos/?id=${id}"><span class="ico">📷</span>Correct photos (owner)</a>` : ""}'+
'<a class="mrow" href="/app/c/${id}/map.kmz" download><span class="ico">💾</span>Download for Google My Maps (KMZ)</a>'+
'<a class="mrow" href="/app/c/${id}/map.gpx" download><span class="ico">🧭</span>Download for other map apps (GPX)</a>'+
'<a class="mrow" href="/app/create/"><span class="ico">➕</span>Your custom maps</a>'+
'<div style="padding:8px 14px 10px;font-size:12px;line-height:1.45;color:var(--soft)">Made for you with AI and automatic checks: it may contain mistakes. Check opening hours and local rules. Tell us at info@xdatrys.com.</div>';
m.appendChild(d);})();</script>`;

const slug = (s) => String(s || "map").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "map";
const file = (body, type, name) => new Response(body, { headers: { "content-type": type, "content-disposition": `attachment; filename="${name}"`,
  "cache-control": "private, max-age=0", "x-robots-tag": "noindex" } });

export async function onRequestGet({ request, env, params }) {
  const parts = [].concat(params.path || []);
  const id = parts[0] || "";
  if (!/^[a-f0-9]{16}$/.test(id)) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  if (parts.length === 1 && !url.pathname.endsWith("/")) return Response.redirect(url.origin + url.pathname + "/" + url.search, 301);
  const rest = parts.slice(1).join("/") || "index.html";
  if (rest.includes("..")) return new Response("Not found", { status: 404 });
  const w = await who(request, env);
  const row = env.MEMBERS && await env.MEMBERS.prepare("SELECT email, status, label FROM custom_maps WHERE id = ?1").bind(id).first();
  if (!row || row.status !== "done") return new Response("Not found", { status: 404 });
  if (!(w.role === "owner" || (w.email && w.email === row.email))) {
    return (request.headers.get("Accept") || "").includes("text/html")
      ? Response.redirect(url.origin + "/account/?next=" + encodeURIComponent(url.pathname), 302)
      : new Response(JSON.stringify({ ok: false, error: "This map belongs to another member." }), { status: 401, headers: { "content-type": "application/json" } });
  }
  if (!env.TILES) return new Response("Not available", { status: 503 });
  const get = (name) => env.TILES.get(`custom/${id}/${name}`);

  if (rest === "map.kmz" || rest === "map.gpx" || rest === "offline.json") {
    const sp = await get("spots.json");
    if (!sp) return new Response("Not found", { status: 404 });
    const spots = await sp.json();
    if (rest === "map.kmz") return file(kmz(kml(row.label, spots)), "application/vnd.google-earth.kmz", `Xdatrys-${slug(row.label)}.kmz`);
    if (rest === "map.gpx") return file(gpx(row.label, spots), "application/gpx+xml", `Xdatrys-${slug(row.label)}.gpx`);
    const [page, cfg] = await Promise.all([get("index.html"), get("map.js")]);
    if (!page || !cfg) return new Response("Not found", { status: 404 });
    const c = JSON.parse((await cfg.text()).replace(/^[^=]*=\s*/, "").replace(/;\s*$/, ""));
    return new Response(JSON.stringify(offline(id, c, spots, await page.text())), { headers: { "content-type": "application/json", "cache-control": "private, no-store" } });
  }

  const obj = await get(rest);
  if (!obj) return new Response("Not found", { status: 404 });
  const ext = (rest.split(".").pop() || "").toLowerCase();
  const headers = { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": rest === "spots.json" ? "private, no-cache" : "private, max-age=300", "x-robots-tag": "noindex" };   // spots.json can be corrected
  if (rest === "index.html") return new Response((await obj.text()).replace("</body>", MENU(id, w.role === "owner") + "\n</body>"), { headers });
  return new Response(obj.body, { headers });
}
