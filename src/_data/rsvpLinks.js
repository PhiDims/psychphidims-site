// Short invitation links for events, e.g. psychphidims.com/heartfires
// Each one opens the events page with that event's RSVP form already open.
import { readFileSync } from "node:fs";
import { eventId, eventDate } from "../../worker/event-id.js";

const RESERVED = new Set(["about", "speaking", "writing", "contact", "where-ill-be", "thanks", "admin", "api", "rsvps", "assets", "images", "events", "affirmation", "substack", "book", "404"]);

export default function () {
  const data = JSON.parse(readFileSync(new URL("./events.json", import.meta.url), "utf8"));
  const seen = new Set();
  return (data.events || [])
    .filter((e) => e && e.title && eventDate(e.date) && e.short_link)
    .map((e) => ({
      slug: String(e.short_link).toLowerCase().trim().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40),
      id: eventId(e),
      rsvp: !!e.rsvp,
      title: e.title,
      date: eventDate(e.date),
      time: e.time || "",
      location: e.online ? "Online" : (e.location || ""),
      description: e.description || "",
      image: e.image || ""
    }))
    .filter((l) => l.slug && !RESERVED.has(l.slug) && !seen.has(l.slug) && seen.add(l.slug));
}
