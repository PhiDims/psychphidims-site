// RSVPs for "Where I'll be" events.
//   POST /api/rsvp      saves one response (from the form on an event card)
//   GET  /rsvps         private list of responses (password protected)
//   GET  /rsvps.csv     the same list as a spreadsheet download
//   POST /rsvps         remove one response (from the private list)
// Responses are stored in the Cloudflare D1 database bound as RSVP_DB.
// The list password is the Worker secret RSVP_PASSWORD.
import events from "../src/_data/events.json";
import { eventId, eventDate } from "./event-id.js";

const LAGOS_MS = 3600e3;
const todayLagos = () => new Date(Date.now() + LAGOS_MS).toISOString().slice(0, 10);

const rsvpEvents = () =>
  (events.events || [])
    .filter((e) => e && e.title && e.rsvp && eventDate(e.date))
    .map((e) => ({ id: eventId(e), title: e.title, date: eventDate(e.date), end: eventDate(e.end_date) || eventDate(e.date), link: e.short_link ? String(e.short_link).toLowerCase().trim().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") : "" }));

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });

const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- saving a response ----------
export async function saveRsvp(request, env) {
  if (request.method !== "POST") return json({ ok: false, error: "Use the form on the event page." }, 405);
  if (!env.RSVP_DB) return json({ ok: false, error: "RSVPs are not switched on yet." }, 503);

  let body = {};
  try {
    const type = request.headers.get("content-type") || "";
    body = type.includes("application/json") ? await request.json() : Object.fromEntries(await request.formData());
  } catch (e) {
    return json({ ok: false, error: "Something went wrong. Please try again." }, 400);
  }

  if (clean(body.website, 200)) return json({ ok: true }); // honeypot: quietly ignore bots

  const ev = rsvpEvents().find((e) => e.id === clean(body.event_id, 120));
  if (!ev) return json({ ok: false, error: "This event isn't taking RSVPs." }, 404);
  if (ev.end < todayLagos()) return json({ ok: false, error: "This event has already taken place." }, 410);

  const name = clean(body.name, 80);
  const phone = clean(body.phone, 25);
  const email = clean(body.email, 120);
  const message = clean(body.message, 500);
  const wish = clean(body.wish, 1000);
  const guests = Math.min(20, Math.max(1, parseInt(body.guests, 10) || 1));

  if (name.length < 2) return json({ ok: false, error: "Please enter your name." }, 400);
  if ((phone.match(/\d/g) || []).length < 7) return json({ ok: false, error: "Please enter a phone or WhatsApp number." }, 400);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: "Please check your email address, or leave it empty." }, 400);

  const ip = request.headers.get("cf-connecting-ip") || "";
  const ipHash = ip ? (await sha256("psychphidims-rsvp:" + ip)).slice(0, 32) : null;
  const now = new Date().toISOString();

  if (ipHash) {
    const since = new Date(Date.now() - 10 * 60e3).toISOString();
    const recent = await env.RSVP_DB.prepare("SELECT COUNT(*) AS n FROM rsvps WHERE ip_hash = ? AND created_at > ?").bind(ipHash, since).first();
    if (recent && recent.n >= 6) return json({ ok: false, error: "Thank you! We've received several responses from you already." }, 429);
  }

  await env.RSVP_DB.prepare(
    "INSERT INTO rsvps (event_id, event_title, event_date, name, phone, email, guests, message, wish, created_at, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(ev.id, ev.title, ev.date, name, phone, email || null, guests, message || null, wish || null, now, ipHash).run();

  return json({ ok: true, name });
}

// ---------- the private list ----------
function authorised(request, env) {
  const pass = env.RSVP_PASSWORD || "";
  const h = request.headers.get("authorization") || "";
  if (!pass || !h.startsWith("Basic ")) return false;
  let given = "";
  try { given = atob(h.slice(6)).split(":").slice(1).join(":"); } catch (e) { return false; }
  if (given.length !== pass.length) return false;
  let diff = 0;
  for (let i = 0; i < pass.length; i++) diff |= given.charCodeAt(i) ^ pass.charCodeAt(i);
  return diff === 0;
}

const privateHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const niceDate = (d) => (d ? `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : "");
const lagosTime = (iso) => {
  const t = new Date(Date.parse(iso) + LAGOS_MS).toISOString();
  return `${niceDate(t.slice(0, 10))}, ${t.slice(11, 16)}`;
};
const csvCell = (v) => {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formulas
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function rsvpList(request, env, url) {
  if (!env.RSVP_PASSWORD || !env.RSVP_DB) {
    return new Response("RSVPs are not switched on yet.", { status: 503, headers: privateHeaders });
  }
  if (!authorised(request, env)) {
    return new Response("Please sign in to see RSVPs.", {
      status: 401,
      headers: { ...privateHeaders, "WWW-Authenticate": 'Basic realm="PsychPhiDims RSVPs", charset="UTF-8"' }
    });
  }

  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) return new Response("Not allowed.", { status: 403, headers: privateHeaders });
    const form = await request.formData();
    const id = parseInt(form.get("delete_id"), 10);
    if (id > 0) await env.RSVP_DB.prepare("DELETE FROM rsvps WHERE id = ?").bind(id).run();
    return new Response(null, { status: 303, headers: { ...privateHeaders, Location: "/rsvps" + (form.get("event") ? "?event=" + encodeURIComponent(form.get("event")) : "") } });
  }

  const only = url.searchParams.get("event") || "";
  const stmt = only
    ? env.RSVP_DB.prepare("SELECT * FROM rsvps WHERE event_id = ? ORDER BY created_at ASC").bind(only)
    : env.RSVP_DB.prepare("SELECT * FROM rsvps ORDER BY event_date DESC, created_at ASC");
  const rows = (await stmt.all()).results || [];

  if (url.pathname.endsWith(".csv")) {
    const head = ["Event", "Event date", "Name", "Phone / WhatsApp", "Email", "People", "Message", "Prayer or wish", "Received (WAT)"];
    const lines = [head.map(csvCell).join(",")].concat(
      rows.map((r) => [r.event_title, r.event_date, r.name, r.phone, r.email, r.guests, r.message, r.wish, lagosTime(r.created_at)].map(csvCell).join(","))
    );
    const fname = (only || "all-events") + "-rsvps.csv";
    return new Response("\ufeff" + lines.join("\r\n"), {
      headers: { ...privateHeaders, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${fname}"` }
    });
  }

  // Group by event, newest event first
  const groups = [];
  const byId = {};
  for (const r of rows) {
    if (!byId[r.event_id]) { byId[r.event_id] = { id: r.event_id, title: r.event_title, date: r.event_date, rows: [] }; groups.push(byId[r.event_id]); }
    byId[r.event_id].rows.push(r);
  }
  const today = todayLagos();
  const totalPeople = rows.reduce((n, r) => n + (r.guests || 1), 0);

  const section = (g) => {
    const people = g.rows.reduce((n, r) => n + (r.guests || 1), 0);
    const status = g.date >= today ? "Upcoming" : "Past";
    const body = g.rows.map((r, i) => {
      const digits = String(r.phone || "").replace(/\D/g, "").replace(/^0/, "234");
      return `<tr>
        <td>${i + 1}</td>
        <td><strong>${esc(r.name)}</strong></td>
        <td><a href="tel:${esc(r.phone)}">${esc(r.phone)}</a><br><a href="https://wa.me/${esc(digits)}" target="_blank" rel="noopener">WhatsApp</a></td>
        <td>${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : ""}</td>
        <td class="num">${esc(r.guests)}</td>
        <td>${esc(r.message || "")}${r.wish ? `<div class="wish"><span>Prayer or wish</span>${esc(r.wish)}</div>` : ""}</td>
        <td class="when">${esc(lagosTime(r.created_at))}</td>
        <td><form method="post" onsubmit="return confirm('Remove ${esc(r.name).replace(/'/g, "")} from this list?')"><input type="hidden" name="delete_id" value="${r.id}"><input type="hidden" name="event" value="${esc(only)}"><button type="submit" aria-label="Remove ${esc(r.name)}">Remove</button></form></td>
      </tr>`;
    }).join("");
    return `<section>
      <div class="ev-head">
        <div><span class="tag">${status}</span><h2>${esc(g.title)}</h2><p>${esc(niceDate(g.date))}</p></div>
        <div class="stats"><span><b>${people}</b> ${people === 1 ? "person" : "people"}</span><span><b>${g.rows.length}</b> ${g.rows.length === 1 ? "response" : "responses"}</span></div>
      </div>
      <div class="actions">${(() => { const ev = rsvpEvents().find((e) => e.id === g.id); return ev && ev.link ? `Invitation link: <a href="/${esc(ev.link)}" target="_blank" rel="noopener">${esc(url.host)}/${esc(ev.link)}</a> · ` : ""; })()}<a href="/rsvps.csv?event=${encodeURIComponent(g.id)}">Download spreadsheet</a>${only ? "" : ` · <a href="/rsvps?event=${encodeURIComponent(g.id)}">Only this event</a>`}</div>
      <div class="scroll"><table>
        <thead><tr><th>#</th><th>Name</th><th>Phone</th><th>Email</th><th class="num">People</th><th>Message and wishes</th><th>Received</th><th></th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>
    </section>`;
  };

  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>RSVPs | PsychPhiDims</title>
<style>
:root{--ground:#F5EFE4;--paper:#FBF8F2;--line:#E3D8C6;--ink:#231C17;--muted:#5C5047;--accent:#A4452A;--green:#26382E;--sand:#EADFCC}
*{box-sizing:border-box}body{margin:0;background:var(--ground);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:1200px;margin:0 auto;padding:32px 20px 64px}
h1{font-family:Georgia,serif;font-weight:400;font-size:clamp(30px,4vw,44px);margin:0 0 6px}
.sub{color:var(--muted);margin:0 0 28px}.top{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;margin-bottom:28px}
a{color:var(--accent)}.btn{display:inline-block;padding:10px 18px;border-radius:999px;background:var(--accent);color:#fff;text-decoration:none;font-weight:700}
section{background:var(--paper);border:1px solid var(--line);border-radius:18px;padding:22px;margin-bottom:22px}
.ev-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px}.ev-head h2{font-family:Georgia,serif;font-weight:600;font-size:24px;margin:6px 0 2px}.ev-head p{margin:0;color:var(--muted)}
.tag{display:inline-block;padding:3px 10px;border-radius:999px;background:var(--sand);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--accent)}
.stats{display:flex;gap:18px;align-items:flex-end}.stats span{color:var(--muted)}.stats b{display:block;font-size:30px;font-family:Georgia,serif;color:var(--green);font-weight:600}
.actions{margin:14px 0 10px;font-size:15px}.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:15px;min-width:760px}th,td{text-align:left;padding:10px 8px;border-top:1px solid var(--line);vertical-align:top}th{font-size:13px;color:var(--muted);font-weight:600}
.num{text-align:right}.when{white-space:nowrap;color:var(--muted);font-size:14px}
button{border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;color:var(--muted);cursor:pointer}button:hover{color:var(--accent);border-color:var(--accent)}
.wish{margin-top:8px;padding:10px 12px;border-radius:12px;background:var(--sand);font-family:Georgia,serif;font-size:16px}.wish span{display:block;font-family:system-ui,sans-serif;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);margin-bottom:4px}
.empty{padding:32px;text-align:center;color:var(--muted)}
</style></head><body><div class="wrap">
<h1>RSVPs</h1>
<p class="sub">${rows.length} ${rows.length === 1 ? "response" : "responses"} · ${totalPeople} ${totalPeople === 1 ? "person" : "people"} in total${only ? " for this event" : ""}. Private page: please don't share the password.</p>
<div class="top"><a class="btn" href="/rsvps.csv${only ? "?event=" + encodeURIComponent(only) : ""}">Download ${only ? "this list" : "everything"} as a spreadsheet</a>${only ? '<a href="/rsvps">All events</a>' : ""}<a href="/where-ill-be/">View the events page</a></div>
${groups.length ? groups.map(section).join("") : '<section class="empty">No RSVPs yet. They will appear here as soon as people fill in the form.</section>'}
</div></body></html>`;
  return new Response(page, { headers: { ...privateHeaders, "Content-Type": "text/html; charset=utf-8" } });
}
