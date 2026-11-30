// Custom maps C2: the member's maps (newest first) and credits; ?id= returns one map (for the progress screen).
// 2026-11-30 (C6, decision Q6): anyone signed in sees the finished maps they made, also after Pro has ended.
import { proUser, credits, publicMap, J } from "../../_lib/custom.js";
import { who } from "../../_lib/auth.js";

export async function onRequestGet({ request, env }) {
  if (!env.MEMBERS) return J({ ok: false, error: "Not available right now." }, 503);
  const pro = await proUser(request, env);
  const w = pro || await who(request, env);
  if (!w.email) return J({ ok: false, error: "Please sign in." }, 401);
  const own = w.role === "owner" ? 1 : 0;
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    const r = await env.MEMBERS.prepare("SELECT * FROM custom_maps WHERE id = ?1 AND (email = ?2 OR (?3 AND email = 'owner'))").bind(id, w.email, own).first();
    // 2026-11-25: when the map builder last reported in (seconds ago), so the waiting screen can say it is offline
    const hb = await env.MEMBERS.prepare("SELECT at FROM build_status WHERE k = 'custom_builder'").first();
    const builderAgo = hb ? Math.max(0, Math.floor(Date.now() / 1000) - hb.at) : null;
    return r ? J({ ok: true, map: publicMap(r), builderAgo }) : J({ ok: false, error: "Map not found." }, 404);
  }
  const rows = (await env.MEMBERS.prepare("SELECT * FROM custom_maps WHERE (email = ?1 OR (?2 AND email = 'owner')) AND status != 'removed' ORDER BY made DESC LIMIT 100")
    .bind(w.email, own).all()).results;
  if (!pro) return J({ ok: true, pro: false, maps: rows.filter((r) => r.status === "done").map(publicMap), credits: null });
  return J({ ok: true, pro: true, maps: rows.map(publicMap), credits: await credits(env, w.email, !!own) });
}
