// Custom maps C2: the map builder's side of the queue (this PC now, the Droplet later; header X-Builder-Key).
//   POST {action:"claim", by}                 -> the oldest waiting map, marked building (or {map:null})
//   POST {action:"update", id, step?, progress?, ai_cost_add?, status?, used?, result?, error?}
//        status "done": charge 'used' credits (never more than the hold), give the rest back
//        status "failed": give all held credits back
import { isBuilder, ledger, J, now } from "../../_lib/custom.js";
import { sendMail } from "../../_lib/auth.js";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// 2026-11-30 (C6): the member is emailed when the map is ready, or when it could not be made
async function tell(env, r, ok, spots) {
  const link = `${env.SITE_URL}/app/c/${r.id}/`, create = `${env.SITE_URL}/app/create/`;
  const button = (href, label) => `<p><a href="${href}" style="display:inline-block;background:#FF00FF;color:#fff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:600">${label}</a></p>`;
  if (ok) return sendMail(env, r.email, `Your map of ${r.label} is ready`,
    `Your custom map "${r.label}" (${spots} spots) is ready:\n${link}\n\nOpen it on your phone and use the menu to save it for use without signal, or to download a copy. If asked, sign in with this email address.\n\nThe map was made automatically with AI and checked automatically, so it may contain mistakes.\nXdatrys, info@xdatrys.com`,
    `<p>Your custom map <b>${esc(r.label)}</b> (${spots} spots) is ready.</p>${button(link, "Open your map")}<p>Open it on your phone and use the menu to save it for use without signal, or to download a copy. If asked, sign in with this email address.</p><p style="color:#666;font-size:13px">The map was made automatically with AI and checked automatically, so it may contain mistakes. Questions: info@xdatrys.com</p>`);
  return sendMail(env, r.email, `We could not make your map of ${r.label}`,
    `We could not make your custom map "${r.label}". No credits were used. You can try again, perhaps with a larger area or more photo themes:\n${create}\n\nXdatrys, info@xdatrys.com`,
    `<p>We could not make your custom map <b>${esc(r.label)}</b>. <b>No credits were used.</b> You can try again, perhaps with a larger area or more photo themes.</p>${button(create, "Try again")}`);
}
async function fail(env, r, error) {
  const done = await env.MEMBERS.prepare("UPDATE custom_maps SET status = 'failed', used = 0, finished = ?2, step = 'Not made', error = ?3 WHERE id = ?1 AND status = 'building' RETURNING id")
    .bind(r.id, now(), error).first();
  if (!done) return;
  if (r.hold) await ledger(env, r.email, -r.hold, "release", r.id, "failed", r.made);
  await tell(env, r, false);
}

export async function onRequestPost({ request, env }) {
  if (!isBuilder(request, env)) return J({ ok: false }, 401);
  let b; try { b = await request.json(); } catch { return J({ ok: false }, 400); }
  if (b.action === "heartbeat" || b.action === "claim") {   // 2026-11-25: the builder reports in; the waiting screen shows 'offline' when it stops
    await env.MEMBERS.prepare("INSERT INTO build_status (k, v, at) VALUES ('custom_builder', ?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?1, at = ?2")
      .bind(String(b.by || "builder").slice(0, 40), now()).run();
    if (b.action === "heartbeat") return J({ ok: true });
  }
  if (b.action === "claim") {
    // a builder asking for work is not building anything: a map it left half-made (restart, crash), or any older than 4 hours, is closed
    const stuck = (await env.MEMBERS.prepare("SELECT * FROM custom_maps WHERE status = 'building' AND (claimed_by = ?1 OR started < ?2)")
      .bind(String(b.by || "builder").slice(0, 40), now() - 4 * 3600).all()).results;
    for (const s of stuck) await fail(env, s, "Something went wrong while making this map. No credits were used; please try again.");
    const r = await env.MEMBERS.prepare("UPDATE custom_maps SET status = 'building', started = ?1, claimed_by = ?2, step = 'Choosing the spots' " +
      "WHERE id = (SELECT id FROM custom_maps WHERE status = 'queued' ORDER BY made LIMIT 1) RETURNING *").bind(now(), String(b.by || "builder").slice(0, 40)).first();
    return J({ ok: true, map: r ? { ...r, request: JSON.parse(r.request) } : null });
  }
  if (b.action === "update") {
    const r = await env.MEMBERS.prepare("SELECT * FROM custom_maps WHERE id = ?1").bind(String(b.id || "")).first();
    if (!r) return J({ ok: false, error: "no such map" }, 404);
    if (r.status !== "building") return J({ ok: false, error: "map is " + r.status }, 409);
    const sets = [], vals = [];
    const put = (col, v) => { sets.push(`${col} = ?${vals.length + 1}`); vals.push(v); };
    if (b.step) put("step", String(b.step).slice(0, 120));
    if (b.progress) put("progress", JSON.stringify(b.progress));
    if (b.ai_cost_add) put("ai_cost", (r.ai_cost || 0) + Math.max(0, +b.ai_cost_add || 0));
    if (b.status === "done") {
      const used = Math.max(0, Math.min(r.hold, Math.round(+b.used || 0)));
      put("status", "done"); put("used", used); put("finished", now()); put("step", "Your map is ready");
      if (b.result) put("result", JSON.stringify(b.result));
      if (r.hold - used) await ledger(env, r.email, -(r.hold - used), "release", r.id, `charged ${used} of ${r.hold}`, r.made);
    } else if (b.status === "failed") {
      put("status", "failed"); put("used", 0); put("finished", now()); put("error", String(b.error || "").slice(0, 300) || null);
      if (r.hold) await ledger(env, r.email, -r.hold, "release", r.id, "failed", r.made);
    }
    if (!sets.length) return J({ ok: true });
    vals.push(r.id);
    await env.MEMBERS.prepare(`UPDATE custom_maps SET ${sets.join(", ")} WHERE id = ?${vals.length}`).bind(...vals).run();
    if (b.status === "done" || b.status === "failed") await tell(env, r, b.status === "done", (b.result && +b.result.spots) || r.size);
    return J({ ok: true });
  }
  return J({ ok: false, error: "unknown action" }, 400);
}
