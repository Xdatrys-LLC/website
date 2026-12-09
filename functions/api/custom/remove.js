// Custom maps: the member deletes one of their finished maps from the phone app (2026-12-09, Ifan).
// Soft delete: status becomes 'removed', so the list (mine.js) no longer shows it and its address answers 404 (app/c).
// Credits already spent are not given back. Works for any signed-in owner of the map, also after Pro has ended.
import { proUser, J } from "../../_lib/custom.js";
import { who } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.MEMBERS) return J({ ok: false, error: "Not available right now." }, 503);
  const w = (await proUser(request, env)) || await who(request, env);
  if (!w || !w.email) return J({ ok: false, error: "Please sign in." }, 401);
  let b; try { b = await request.json(); } catch { return J({ ok: false }, 400); }
  const id = String(b.id || "");
  if (!/^[a-f0-9]{16}$/.test(id)) return J({ ok: false, error: "Map not found." }, 404);
  const own = w.role === "owner" ? 1 : 0;
  const r = await env.MEMBERS.prepare("UPDATE custom_maps SET status = 'removed' WHERE id = ?1 AND (email = ?2 OR (?3 AND email = 'owner')) AND status IN ('done','failed','cancelled') RETURNING id")
    .bind(id, w.email, own).first();
  return r ? J({ ok: true }) : J({ ok: false, error: "Map not found." }, 404);
}
