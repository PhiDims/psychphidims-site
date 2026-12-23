// Cloudflare Worker entry for psychphidims.com
// Pages and images are served from the built site (_site).
// Only the live features below run as code: Substack posts, the daily affirmation and RSVPs.
import { onRequestGet as substack } from "../functions/api/substack.js";
import { onRequestGet as affirmation } from "../functions/api/affirmation.js";
import { saveRsvp, rsvpList } from "./rsvp.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const context = { request, env, waitUntil: (p) => ctx.waitUntil(p) };

    if (url.pathname === "/api/substack") return substack(context);
    if (url.pathname === "/api/affirmation") return affirmation(context);
    if (url.pathname === "/api/rsvp") return saveRsvp(request, env);
    if (url.pathname === "/rsvps" || url.pathname === "/rsvps.csv") return rsvpList(request, env, url);

    return env.ASSETS.fetch(request);
  }
};
