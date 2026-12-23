import { eventId } from "./worker/event-id.js";
import markdownIt from "markdown-it";

const md = markdownIt({ html: false, linkify: true, breaks: false });

export default function (eleventyConfig) {
  // Files copied to the site as they are
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("src/images");
  eleventyConfig.addPassthroughCopy("src/admin");
  eleventyConfig.addPassthroughCopy({ "src/_headers": "_headers" });
  eleventyConfig.addPassthroughCopy({ "src/_redirects": "_redirects" });
  eleventyConfig.addPassthroughCopy({ "src/favicon.svg": "favicon.svg" });

  // Markdown for longer text fields written in the editor
  eleventyConfig.addFilter("md", (value) => (value ? md.render(String(value)) : ""));
  eleventyConfig.addFilter("mdInline", (value) => (value ? md.renderInline(String(value)) : ""));

  // Current year for the footer
  eleventyConfig.addFilter("year", () => new Date().getFullYear());

  // Two-digit numbering (01, 02 …)
  eleventyConfig.addFilter("pad2", (n) => String(n).padStart(2, "0"));

  // YouTube video id from any common YouTube link
  eleventyConfig.addFilter("youtubeId", (url) => {
    if (!url) return "";
    const m = String(url).match(/(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : "";
  });

  // Remove a trailing slash so URLs join cleanly
  eleventyConfig.addFilter("trimSlash", (url) => String(url || "").replace(/\/+$/, ""));

  // ---- "Where I'll be" helpers ----
  const iso = (v) => {
    if (!v) return "";
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    const m = String(v).match(/\d{4}-\d{2}-\d{2}/);
    return m ? m[0] : "";
  };
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  eleventyConfig.addFilter("isoDate", iso);
  eleventyConfig.addFilter("eventId", (ev) => eventId(ev));
  eleventyConfig.addFilter("evDay", (v) => { const d = iso(v); return d ? String(Number(d.slice(8, 10))) : ""; });
  eleventyConfig.addFilter("evMon", (v) => { const d = iso(v); return d ? MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3) : ""; });
  eleventyConfig.addFilter("evYear", (v) => { const d = iso(v); return d ? d.slice(0, 4) : ""; });
  eleventyConfig.addFilter("evLong", (v) => { const d = iso(v); return d ? `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : ""; });
  eleventyConfig.addFilter("evRange", (start, end) => {
    const a = iso(start), b = iso(end);
    if (!a) return "";
    const long = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
    if (!b || b === a) return long(a);
    if (a.slice(0, 7) === b.slice(0, 7)) return `${Number(a.slice(8, 10))} to ${long(b)}`;
    return `${long(a)} to ${long(b)}`;
  });
  // Google Calendar all-day range: YYYYMMDD/YYYYMMDD (end is exclusive)
  eleventyConfig.addFilter("gcalDates", (start, end) => {
    const a = iso(start); if (!a) return "";
    const b = iso(end) || a;
    const next = new Date(Date.parse(b + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
    return a.replace(/-/g, "") + "/" + next.replace(/-/g, "");
  });
  // Events sorted by date; "asc" or "desc"
  eleventyConfig.addFilter("sortEvents", (list, dir) => {
    const arr = (list || []).filter((e) => e && e.title && iso(e.date));
    arr.sort((x, y) => iso(x.date).localeCompare(iso(y.date)));
    return dir === "desc" ? arr.reverse() : arr;
  });
  // Build-time guess of past/upcoming (the browser re-checks daily)
  eleventyConfig.addFilter("isPast", (e) => {
    const end = iso(e && (e.end_date || e.date));
    const today = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
    return end ? end < today : false;
  });

  eleventyConfig.addFilter("countUpcoming", (list) => {
    const today = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
    return (list || []).filter((e) => e && e.title && iso(e.date) && iso(e.end_date || e.date) >= today).length;
  });

  return {
    dir: { input: "src", includes: "_includes", data: "_data", output: "_site" },
    templateFormats: ["njk", "md"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk"
  };
}
