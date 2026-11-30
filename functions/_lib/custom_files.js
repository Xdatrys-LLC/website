// Custom maps (Pro), step C6 (2026-11-30): files made on the fly from a finished map's own data in R2 (custom/<id>/):
//   map.kmz and map.gpx - the copy the member keeps (decision Q6): pins, where to stand, the texts
//   offline.json        - the list "Save map for offline use" stores on the phone
// Nothing extra is stored, so every existing and future custom map has them.
const enc = new TextEncoder();
const x = (s) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const CREDIT = "Map data (c) OpenStreetMap contributors (ODbL). Texts and selection (c) Xdatrys LLC. Made automatically with AI and automatic checks: it may contain mistakes.";

function describe(s) {
  const t = s.text || {}, p = t.shooting_on_your_phone || {};
  return [t.description,
    t.geographic_location && "Where it is: " + t.geographic_location,
    t.directions_text && "Getting there: " + t.directions_text,
    p.where_to_stand && "Where to stand: " + p.where_to_stand,
    p.phone_lens && "Lens: " + p.phone_lens,
    p.how_to_frame && "How to frame it: " + p.how_to_frame,
    p.phone_settings_tip && "Phone settings: " + p.phone_settings_tip,
    p.best_time && "Best time: " + p.best_time,
    t.access_note && "Good to know: " + t.access_note].filter(Boolean).join("\n\n");
}

// every point of the map: the sight, and the stand-here point where we have one
function points(spots) {
  const out = [];
  for (const s of spots.filter((v) => v.in_cut !== false && v.pin)) {
    out.push({ name: `${s.rank}. ${s.name}`, at: s.pin, text: describe(s), stand: false });
    if (!s.nophone && s.camera && (s.camera[0] !== s.pin[0] || s.camera[1] !== s.pin[1]))
      out.push({ name: `${s.rank}. Stand here`, at: s.camera, text: `Stand here to photograph ${s.name}.`, stand: true });
  }
  return out;
}

export function kml(title, spots) {
  const pm = points(spots).map((p) => `<Placemark><name>${x(p.name)}</name><description>${x(p.text)}</description>` +
    `<styleUrl>#${p.stand ? "stand" : "sight"}</styleUrl><Point><coordinates>${p.at[0]},${p.at[1]},0</coordinates></Point></Placemark>`).join("\n");
  const style = (id, colour) => `<Style id="${id}"><IconStyle><color>${colour}</color><Icon><href>https://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle></Style>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(title)}</name>` +
    `<description>${x(CREDIT)}</description>${style("sight", "ffff00ff")}${style("stand", "ffffc200")}\n${pm}\n</Document></kml>\n`;
}

export function gpx(title, spots) {
  const w = points(spots).map((p) => `<wpt lat="${p.at[1]}" lon="${p.at[0]}"><name>${x(p.name)}</name><desc>${x(p.text)}</desc></wpt>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Xdatrys Maps" xmlns="http://www.topografix.com/GPX/1/1">` +
    `<metadata><name>${x(title)}</name><desc>${x(CREDIT)}</desc></metadata>\n${w}\n</gpx>\n`;
}

// KMZ = a zip holding doc.kml. Written here as an uncompressed ("stored") zip, so no library is needed.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function kmz(kmlText) {
  const name = enc.encode("doc.kml"), data = enc.encode(kmlText), crc = crc32(data), n = name.length, len = data.length;
  const out = new Uint8Array(30 + n + len + 46 + n + 22), v = new DataView(out.buffer);
  const u16 = (o, a) => v.setUint16(o, a, true), u32 = (o, a) => v.setUint32(o, a, true);
  u32(0, 0x04034b50); u16(4, 20); u16(12, 33); u32(14, crc); u32(18, len); u32(22, len); u16(26, n);
  out.set(name, 30); out.set(data, 30 + n);
  const c = 30 + n + len;
  u32(c, 0x02014b50); u16(c + 4, 20); u16(c + 6, 20); u16(c + 14, 33); u32(c + 16, crc); u32(c + 20, len); u32(c + 24, len); u16(c + 28, n);
  out.set(name, c + 46);
  const e = c + 46 + n;
  u32(e, 0x06054b50); u16(e + 8, 1); u16(e + 10, 1); u32(e + 12, 46 + n); u32(e + 16, c);
  return out;
}

// ---- offline list
const xy = (lon, lat, z) => {
  const n = 2 ** z, r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  const clamp = (v) => Math.max(0, Math.min(n - 1, v));
  return [clamp(Math.floor(((lon + 180) / 360) * n)), clamp(Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n))];
};
const LIMIT = 1600;   // most tiles saved for one map (about what a library city map holds)

export function offline(id, cfg, spots, page) {
  const base = `/app/c/${id}/`, tiles = new Set();
  const add = (w, s, e, n, z) => {
    const [x0, y0] = xy(w, n, z), [x1, y1] = xy(e, s, z);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { if (tiles.size >= LIMIT) return; tiles.add(cfg.tiles.replace("{z}", z).replace("{x}", i).replace("{y}", j)); }
  };
  const b = cfg.bounds || [0, 0, 0, 0];                                   // [west, south, east, north] of the spots
  const span = Math.max(b[2] - b[0], b[3] - b[1], 0.02);
  const fit = Math.max(2, Math.min(14, Math.floor(Math.log2(360 / span))));
  for (let z = Math.max(0, fit - 2); z <= Math.min(14, fit + 2); z++) {   // the whole map, from the opening view inwards
    const [x0, y0] = xy(b[0], b[3], z), [x1, y1] = xy(b[2], b[1], z);
    if ((x1 - x0 + 3) * (y1 - y0 + 3) > 300) break;
    add(b[0] - span * 0.1, b[1] - span * 0.1, b[2] + span * 0.1, b[3] + span * 0.1, z);
  }
  for (const z of [15, 14, 16, 13, 12].filter((v) => v <= 15))            // streets around each spot, most useful first
    for (const s of spots) add(s.pin[0] - 0.006, s.pin[1] - 0.004, s.pin[0] + 0.006, s.pin[1] + 0.004, z);
  const scripts = [...page.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const files = [base, base + "spots.json", base + "v2.json", base + "map.js?v=1", "/fonts/DejaVuSans-Bold.ttf",
    "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css", "/app/", "/app/library.json", "/app/manifest.webmanifest", "/app/icon-192.png", "/app/icon-512.png",
    ...scripts.map((u) => (u.startsWith("http") || u.startsWith("/") ? u : base + u)),
    ...spots.filter((s) => s.photo && s.photo.file).map((s) => base + s.photo.file),
    ...["Noto Sans Medium", "Noto Sans Regular", "Noto Sans Italic"].flatMap((f) => ["0-255", "256-511", "8192-8447"].map(
      (r) => `https://protomaps.github.io/basemaps-assets/fonts/${f.replace(/ /g, "%20")}/${r}.pbf`)),
    ...tiles];
  return { files: [...new Set(files)], approx_mb: Math.round((tiles.size * 0.045 + spots.length * 0.05) * 10) / 10 };   // estimate
}
