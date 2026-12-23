// One stable id per event, shared by the website build and the RSVP code.
// Example: "2027-01-04-heart-fires-an-acoustic-worship-experience"
export function eventDate(v) {
  const m = String(v || "").match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : "";
}

export function eventId(ev) {
  const date = eventDate(ev && ev.date);
  const slug = String((ev && ev.title) || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return date && slug ? `${date}-${slug}` : "";
}
