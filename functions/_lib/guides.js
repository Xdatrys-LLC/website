// Paid guides downloaded as one HTML file (2026-12-16). The files live in the private R2 bucket (binding TILES) under guides/,
// never in this repository. Free to Explorer and Pro members and the owner; everyone else pays once through Stripe.
// To add a guide: upload the file to R2, add an entry here, make its page under /guides/<id>/.
import { stripe } from "./auth.js";
export const GUIDES = {
  caribbean: {
    name: "Pocket Scout: Caribbean, Puerto Rico & Virgin Islands",
    description: "Smartphone photo location guide with 20 locations. One HTML file for your phone or computer.",
    appName: "Pocket Scout Caribbean", shortName: "Caribbean",   // under the home screen icon
    cents: 1500,
    key: "guides/pocket-scout-caribbean.html",
    file: "Pocket-Scout-Caribbean.html",
    page: "/guides/caribbean/",
    cover: "https://xdatrys.com/assets/guides/pocket-scout/PocketScoutCaribbeab1Cover.png",
  },
  "french-polynesia": {
    name: "Pocket Scout: French Polynesia",
    description: "Smartphone photo location guide with 18 locations. One HTML file for your phone or computer.",
    appName: "Pocket Scout French Polynesia", shortName: "Polynesia",
    cents: 1500,
    key: "guides/pocket-scout-french-polynesia.html",
    file: "Pocket-Scout-French-Polynesia.html",
    page: "/guides/french-polynesia/",
    cover: "https://xdatrys.com/assets/guides/pocket-scout/PocketScoutFrenchPolynesiaCover.png",
  },
};
export const guideOf = (id) => (typeof id === "string" && Object.prototype.hasOwnProperty.call(GUIDES, id) ? GUIDES[id] : null);

// true when this Stripe payment page was completed for this guide and the money has not been refunded in full
export async function paidFor(env, id, session) {
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(session || "")) return false;
  const cs = await stripe(env, `checkout/sessions/${session}?expand[]=payment_intent.latest_charge`);
  const m = cs.metadata || {};
  if (m.kind !== "guide" || m.guide !== id || cs.status !== "complete") return false;
  if (!["paid", "no_payment_required"].includes(cs.payment_status)) return false;
  const ch = cs.payment_intent && cs.payment_intent.latest_charge;
  return !(ch && ch.refunded);
}
