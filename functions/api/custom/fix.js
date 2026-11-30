// /api/custom/fix (2026-11-30): the owner corrects the photos on a finished custom map. Owner only. Changes apply at once
// (the map lives in R2 under custom/<id>/, so no PC or Droplet is needed).
//   GET                                     -> the finished custom maps
//   GET  ?id=                               -> that map's spots with their photos
//   POST ?id=&rank=&action=delete|undo      -> take the photo off the spot / put the first one back
//   POST ?id=&rank=&action=replace          -> body = the new picture (JPEG, already resized by the page);
//                                              &meta= JSON with artist, licence, licence_url, source_url, zoom
//   &name= must match the spot (guards against a stale page); &reason= is kept for improving the photo choice.
// The first photo and every change are noted in R2 custom-fixes/<id>.json (never served to members); old files are kept.
import { who, now, J } from "../../_lib/auth.js";

const MAX = 4 * 1024 * 1024;
const KEEP = ["artist", "licence", "licence_url", "source_url", "zoom"];

async function owner(request, env) {
  const w = await who(request, env);
  return w.role === "owner" && env.MEMBERS && env.TILES;
}
const json = async (env, key, other) => { const o = await env.TILES.get(key); return o ? o.json() : other; };
const put = (env, key, value) => env.TILES.put(key, JSON.stringify(value), { httpMetadata: { contentType: "application/json" } });
const row = (env, id) => /^[a-f0-9]{16}$/.test(id) &&
  env.MEMBERS.prepare("SELECT id, label, status FROM custom_maps WHERE id = ?1").bind(id).first();

export async function onRequestGet({ request, env }) {
  if (!await owner(request, env)) return J({ ok: false, error: "Owner only. Please sign in." }, 401);
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    const rows = (await env.MEMBERS.prepare("SELECT id, label, size, made, email FROM custom_maps WHERE status = 'done' ORDER BY made DESC LIMIT 200").all()).results;
    return J({ ok: true, maps: rows.map((r) => ({ id: r.id, label: r.label, size: r.size, made: r.made, mine: r.email === "owner" })) });
  }
  const m = await row(env, id);
  if (!m || m.status !== "done") return J({ ok: false, error: "Map not found." }, 404);
  const [spots, fixes] = await Promise.all([json(env, `custom/${id}/spots.json`, null), json(env, `custom-fixes/${id}.json`, { first: {}, log: [] })]);
  if (!spots) return J({ ok: false, error: "Map files not found." }, 404);
  return J({ ok: true, label: m.label, spots: spots.map((s) => ({ rank: s.rank, name: s.name, photo: s.photo || null, changed: s.rank in fixes.first })) });
}

export async function onRequestPost({ request, env }) {
  if (!await owner(request, env)) return J({ ok: false, error: "Owner only. Please sign in." }, 401);
  const q = new URL(request.url).searchParams;
  const id = q.get("id") || "", rank = +q.get("rank"), action = q.get("action"), reason = (q.get("reason") || "").slice(0, 80);
  if (!["delete", "replace", "undo"].includes(action)) return J({ ok: false, error: "Unknown change." }, 400);
  const m = await row(env, id);
  if (!m || m.status !== "done") return J({ ok: false, error: "Map not found." }, 404);
  const spots = await json(env, `custom/${id}/spots.json`, null);
  const s = spots && spots.find((x) => x.rank === rank);
  if (!s || s.name !== q.get("name")) return J({ ok: false, error: "The page is out of date. Reload it and try again." }, 409);
  const fixes = await json(env, `custom-fixes/${id}.json`, { first: {}, log: [] });
  const before = s.photo || null;

  if (action === "undo") {
    if (!(rank in fixes.first)) return J({ ok: false, error: "Nothing to undo." }, 409);
    if (fixes.first[rank]) s.photo = fixes.first[rank]; else delete s.photo;
    delete fixes.first[rank];
  } else {
    if (action === "delete") {
      if (!before) return J({ ok: false, error: "This spot has no photo." }, 409);
      delete s.photo;
    } else {
      const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (type !== "image/jpeg") return J({ ok: false, error: "Please choose a photo." }, 415);
      const buf = await request.arrayBuffer();
      const b = new Uint8Array(buf);
      if (b.length < 100 || b.length > MAX || b[0] !== 0xff || b[1] !== 0xd8) return J({ ok: false, error: "That photo could not be used." }, 400);
      let meta = {};
      try { meta = JSON.parse(q.get("meta") || "{}"); } catch {}
      const photo = {};
      for (const k of KEEP) if (meta[k]) photo[k] = typeof meta[k] === "number" ? meta[k] : String(meta[k]).slice(0, 400);
      for (const k of ["licence_url", "source_url"]) if (photo[k] && !/^https?:\/\//.test(photo[k])) delete photo[k];
      if (!photo.artist) photo.artist = "© Xdatrys LLC";
      photo.file = `photos/${rank}-${Date.now()}.jpg`;          // a new name, so no browser shows the old picture
      photo.from = "chosen by the owner";
      await env.TILES.put(`custom/${id}/${photo.file}`, buf, { httpMetadata: { contentType: "image/jpeg" } });
      s.photo = photo;
    }
    if (!(rank in fixes.first)) fixes.first[rank] = before;
  }
  fixes.log.push({ at: now(), rank, name: s.name, action, reason, was: before, is: s.photo || null });
  await put(env, `custom/${id}/spots.json`, spots);
  await put(env, `custom-fixes/${id}.json`, fixes);
  return J({ ok: true, photo: s.photo || null, changed: rank in fixes.first });
}
