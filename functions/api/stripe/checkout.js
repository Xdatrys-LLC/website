// Start a Stripe payment page. 2026-11-30: Explorer or Pro (monthly or yearly), an Explorer member's upgrade to Pro, and a
// Pro member's top-up of 50 custom-map credits.
// body: {plan: "explorer" | "pro" | "topup", interval: "month" | "year"}
import { who, J, stripe } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  let b = {}; try { b = await request.json(); } catch {}
  const plan = ["pro", "topup"].includes(b.plan) ? b.plan : "explorer";
  const year = b.interval === "year";
  const price = plan === "topup" ? env.PRICE_TOPUP : plan === "pro" ? (year ? env.PRICE_PRO_YEAR : env.PRICE_PRO_MONTH)
    : (year ? env.PRICE_EXPLORER_YEAR : env.PRICE_EXPLORER_MONTH);
  if (!price) return J({ ok: false, error: "This is not on sale yet." }, 503);
  const w = await who(request, env);
  const m = w.m || {};
  const failed = J({ ok: false, error: "The payment page could not be opened. Please try again." }, 502);

  if (plan === "topup") {
    if (!(w.role === "member" && m.plan === "pro" && m.stripe_customer))
      return J({ ok: false, error: "Extra credits are for Pro members. Please sign in with your Pro email address.", url: "/account/" }, 403);
    try {
      const s = await stripe(env, "checkout/sessions", {
        mode: "payment", "line_items[0][price]": price, "line_items[0][quantity]": "1", customer: m.stripe_customer,
        success_url: env.SITE_URL + "/welcome/?s={CHECKOUT_SESSION_ID}", cancel_url: env.SITE_URL + "/account/",
        "metadata[kind]": "topup", "metadata[email]": w.email, "metadata[site]": "xdatrys",
      });
      return J({ ok: true, url: s.url });
    } catch (e) { return failed; }
  }

  // the owner may also hold a paid membership: treat them as a member, so they are never sold a second subscription
  const paying = w.role === "member" || (w.role === "owner" && !!m.stripe_customer && ["active", "trialing"].includes(m.status));
  if (paying) {
    if (plan === "explorer" || m.plan === "pro") return J({ ok: false, error: "You are already a member.", url: "/account/" }, 409);
    // Explorer -> Pro: change the existing subscription on Stripe's own confirmation page, so nobody pays twice
    try {
      const subs = await stripe(env, `subscriptions?customer=${encodeURIComponent(m.stripe_customer)}&status=all&limit=10`);
      const sub = subs.data.find((s) => ["active", "trialing"].includes(s.status));
      if (!sub) return J({ ok: false, error: "Please check your payment on My account first.", url: "/account/" }, 409);
      const s = await stripe(env, "billing_portal/sessions", {
        customer: m.stripe_customer, return_url: env.SITE_URL + "/account/",
        "flow_data[type]": "subscription_update_confirm",
        "flow_data[subscription_update_confirm][subscription]": sub.id,
        "flow_data[subscription_update_confirm][items][0][id]": sub.items.data[0].id,
        "flow_data[subscription_update_confirm][items][0][price]": price,
        "flow_data[subscription_update_confirm][items][0][quantity]": "1",
        "flow_data[after_completion][type]": "redirect",
        "flow_data[after_completion][redirect][return_url]": env.SITE_URL + "/account/?upgraded=1",
      });
      return J({ ok: true, url: s.url });
    } catch (e) { return failed; }
  }

  const p = {
    mode: "subscription", "line_items[0][price]": price, "line_items[0][quantity]": "1",
    success_url: env.SITE_URL + "/welcome/?s={CHECKOUT_SESSION_ID}", cancel_url: env.SITE_URL + "/join/" + (plan === "pro" ? "?plan=pro" : ""),
    billing_address_collection: "auto", "subscription_data[metadata][site]": "xdatrys",
  };
  if (m.stripe_customer) p.customer = m.stripe_customer;
  else if (w.email && w.email !== "owner") p.customer_email = w.email;
  try {
    const s = await stripe(env, "checkout/sessions", p);
    return J({ ok: true, url: s.url });
  } catch (e) { return failed; }
}
