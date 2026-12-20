// Start the Stripe payment page for one guide (one-time payment). Members and the owner are sent to the free download instead.
// body: {guide: "caribbean", pay: true}   ("pay" lets the owner see the payment page too)
import { who, J, stripe } from "../../_lib/auth.js";
import { guideOf } from "../../_lib/guides.js";

export async function onRequestPost({ request, env }) {
  let b = {}; try { b = await request.json(); } catch {}
  const g = guideOf(b.guide);
  if (!g) return J({ ok: false, error: "This guide is not on sale." }, 404);
  const w = await who(request, env);
  if (w.role === "member" || (w.role === "owner" && !b.pay)) return J({ ok: true, free: true });
  const origin = new URL(request.url).origin;
  const p = {
    mode: "payment", "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(g.cents),
    "line_items[0][price_data][product_data][name]": g.name,
    "line_items[0][price_data][product_data][description]": g.description,
    "line_items[0][price_data][product_data][images][0]": g.cover,
    "line_items[0][price_data][product_data][tax_code]": "txcd_10302000",   // digital book, downloaded, permanent rights
    success_url: origin + g.page + "?s={CHECKOUT_SESSION_ID}", cancel_url: origin + g.page,
    "metadata[kind]": "guide", "metadata[guide]": b.guide, "metadata[site]": "xdatrys",
  };
  if (w.email && w.email !== "owner") p.customer_email = w.email;
  try {
    const s = await stripe(env, "checkout/sessions", p);
    return J({ ok: true, url: s.url });
  } catch (e) {
    // the Stripe message is shown on preview addresses only, to help testing
    const why = /\.pages\.dev$/.test(new URL(request.url).hostname) ? String(e.message || e) : undefined;
    return J({ ok: false, error: "The payment page could not be opened. Please try again.", why }, 502);
  }
}
