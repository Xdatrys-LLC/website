// Custom maps, step C6 (2026-11-30, decision Q5): the one public page "Places our members have mapped".
// Place and theme names only, from our own place list: never who asked or when. A place appears after one member's finished map.
// The owner's own maps are not listed. Search engines may list the page once it has at least one place.
import { MENU } from "../_lib/site_menu.js";
import { isOwnerEmail } from "../_lib/auth.js";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function onRequestGet({ env }) {
  let names = [];
  try {
    const rows = (await env.MEMBERS.prepare("SELECT DISTINCT label, email FROM custom_maps WHERE status = 'done' AND email != 'owner'").all()).results;
    names = [...new Set(rows.filter((r) => !isOwnerEmail(env, r.email)).map((r) => r.label))].sort((a, b) => a.localeCompare(b));
  } catch (e) {}
  const list = names.length ? `<ul>${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`
    : `<p>The first places will appear here as members create their maps.</p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Places our members have mapped · Xdatrys</title><meta name="description" content="Places and photo themes that Xdatrys Pro members have had custom photo maps made for.">
${names.length ? "" : '<meta name="robots" content="noindex">'}<link rel="canonical" href="https://xdatrys.com/places-mapped/"><link rel="icon" href="/favicon.png">
<style>body{margin:0;background:#09090f;color:#ececf3;font-family:Montserrat,system-ui,sans-serif;line-height:1.6}main{max-width:820px;margin:0 auto;padding:36px 16px 60px}
a{color:#00C2FF}ul{columns:2 280px;padding-left:20px}li{break-inside:avoid;margin:4px 0}.b{display:inline-block;background:#FF00FF;color:#fff;border-radius:10px;padding:13px 22px;font-weight:700;text-decoration:none}
footer{text-align:center;color:#8c8c9c;font-size:13px;padding:18px 16px 30px}</style></head><body>
${MENU}
<main><h1>Places our members have mapped</h1>
<p>With Pro you can have a photo map made of any place you plan to visit, or of a photo theme across a country. These are the places members have asked for.</p>
${list}
<p style="margin-top:30px"><a class="b" href="/pricing/">Create your own map with Pro</a></p>
<p style="font-size:14px;color:#a9a9b8">Each custom map is private to the member who made it. Ready-made maps of 210 places are in the <a href="/library/">Map Library</a>.</p></main>
<footer><a href="/terms/">Terms</a> · <a href="/refunds/">Refunds</a> · <a href="/privacy/">Privacy</a> · <a href="/faq/">FAQ</a> · Contact: <a href="mailto:info@xdatrys.com">info@xdatrys.com</a> · Xdatrys LLC, 44 Rue Pasquier, 75008 Paris, France</footer>
</body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=600" } });
}
