// A paid guide's file, from private R2. Allowed for Explorer and Pro members, the owner, or with the id of a completed
// Stripe payment for this guide (?s=cs_...). ?read=1 opens it in the browser; without it the browser downloads it.
import { who } from "../../_lib/auth.js";
import { guideOf, paidFor } from "../../_lib/guides.js";

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url), id = u.searchParams.get("g"), g = guideOf(id);
  if (!g) return new Response("Not found", { status: 404 });
  const w = await who(request, env);
  let ok = w.role === "owner" || w.role === "member";
  if (!ok && u.searchParams.get("s")) {
    try { ok = await paidFor(env, id, u.searchParams.get("s")); }
    catch (e) { return new Response("We could not check your payment just now. Please try again in a minute.", { status: 502, headers: { "cache-control": "no-store" } }); }
  }
  if (!ok) return new Response(null, { status: 302, headers: { Location: u.origin + g.page + "?locked=1", "cache-control": "no-store" } });
  const obj = env.TILES && await env.TILES.get(g.key);
  if (!obj) return new Response("The guide file is not available just now. Please email info@xdatrys.com.", { status: 503 });
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex" };
  if (!u.searchParams.get("read")) headers["content-disposition"] = `attachment; filename="${g.file}"`;
  return new Response(obj.body, { headers });
}
