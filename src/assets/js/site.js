/* PsychPhiDims — small site behaviours (no libraries) */
(function () {
  "use strict";

  /* Mobile menu */
  var toggle = document.querySelector(".menu-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) { nav.classList.remove("is-open"); toggle.setAttribute("aria-expanded", "false"); }
    });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function niceDate(value) {
    var d = value ? new Date(value) : new Date();
    if (isNaN(d)) return "";
    try {
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
    } catch (e) { return d.toDateString(); }
  }

  /* Today's Affirmation */
  var aff = document.querySelector("[data-affirmation]");
  if (aff) {
    var dateEl = aff.querySelector("[data-affirmation-date]");
    var textEl = aff.querySelector("[data-affirmation-text]");
    if (dateEl) dateEl.textContent = niceDate();
    fetch("/api/affirmation", { headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok && r.status !== 204 ? r.json() : null; })
      .then(function (data) {
        if (data && data.text && textEl) {
          textEl.classList.add("is-swapping");
          setTimeout(function () { textEl.textContent = "“" + data.text + "”"; textEl.classList.remove("is-swapping"); }, 220);
        }
        var refEl = aff.querySelector("[data-affirmation-reflection]");
        if (data && data.reflection && refEl) {
          refEl.innerHTML = "<strong>Reflect:</strong>" + esc(data.reflection);
          refEl.hidden = false;
        }
      })
      .catch(function () { /* keep the fallback affirmation */ });

    // Copy and share today's affirmation
    var tools = aff.querySelector("[data-affirmation-tools]");
    if (tools && textEl) {
      tools.hidden = false;
      var shareText = function () { return textEl.textContent.trim() + "\n\nToday's Affirmation from PsychPhiDims: " + location.origin + "/"; };
      var copyBtn = tools.querySelector("[data-aff-copy]"), shareBtn = tools.querySelector("[data-aff-share]");
      copyBtn.addEventListener("click", function () {
        var done = function () { copyBtn.textContent = "Copied"; setTimeout(function () { copyBtn.textContent = "Copy"; }, 1800); };
        if (navigator.clipboard) navigator.clipboard.writeText(shareText()).then(done, function () {});
      });
      shareBtn.addEventListener("click", function () {
        if (navigator.share) navigator.share({ text: shareText() }).catch(function () {});
        else window.open("https://wa.me/?text=" + encodeURIComponent(shareText()), "_blank", "noopener");
      });
    }
  }

  /* Latest Substack posts */
  var lists = document.querySelectorAll("[data-substack-list]");
  if (lists.length) {
    fetch("/api/substack", { headers: { Accept: "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error("feed"); return r.json(); })
      .then(function (data) {
        var posts = (data && data.posts) || [];
        lists.forEach(function (el) { render(el, posts, data && data.home); });
        if (window.__reveal) window.__reveal(document.querySelectorAll("[data-substack-list] > *"));
      })
      .catch(function () {
        lists.forEach(function (el) { render(el, [], null); });
      });
  }

  function render(el, posts, home) {
    var count = parseInt(el.getAttribute("data-count") || "3", 10);
    var offset = parseInt(el.getAttribute("data-offset") || "0", 10);
    var variant = el.getAttribute("data-variant") || "card";
    var items = posts.slice(offset, offset + count);

    if (!items.length) {
      if (offset > 0) { el.innerHTML = ""; return; }
      el.innerHTML = '<p class="feed-note">New writing is on its way. Read the latest on ' +
        '<a href="' + esc(home || "#") + '" target="_blank" rel="noopener">Substack</a>.</p>';
      el.classList.remove("grid", "grid-3");
      return;
    }

    el.innerHTML = items.map(function (p) {
      var img = p.image ? '<img src="' + esc(p.image) + '" alt="" loading="lazy">' : "";
      if (variant === "featured") {
        return '<article class="featured">' +
          '<a class="post" href="' + esc(p.link) + '" target="_blank" rel="noopener"><div class="thumb">' + img + '</div></a>' +
          '<div class="body"><span class="eyebrow">Latest essay</span>' +
          '<h2>' + esc(p.title) + '</h2>' +
          (p.subtitle ? '<p class="lead">' + esc(p.subtitle) + '</p>' : "") +
          '<span class="form-note">' + esc(niceDate(p.date)) + '</span>' +
          '<a class="btn btn-primary" href="' + esc(p.link) + '" target="_blank" rel="noopener">Read on Substack</a></div></article>';
      }
      return '<a class="post" href="' + esc(p.link) + '" target="_blank" rel="noopener">' +
        '<div class="thumb">' + img + '</div>' +
        '<span class="date">' + esc(niceDate(p.date)) + '</span>' +
        '<h3>' + esc(p.title) + '</h3>' +
        (p.subtitle ? '<p>' + esc(p.subtitle) + '</p>' : "") + '</a>';
    }).join("");
  }

  /* Where I'll be: sort events into upcoming and past by today's date in Nigeria */
  var todayLagos = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
  var isDone = function (el) { var e = el.getAttribute("data-end"); return e && e < todayLagos; };
  document.querySelectorAll("[data-event]").forEach(function (el) { el.hidden = isDone(el); });
  document.querySelectorAll("[data-event-past]").forEach(function (el) { el.hidden = !isDone(el); });
  var up = document.querySelector("[data-events-upcoming]");
  if (up) {
    var anyUp = up.querySelectorAll("[data-event]:not([hidden])").length > 0;
    var empty = up.querySelector("[data-events-empty]");
    if (empty) empty.hidden = anyUp;
  }
  var pastSec = document.querySelector("[data-events-past]");
  if (pastSec) pastSec.hidden = pastSec.querySelectorAll("[data-event-past]:not([hidden])").length === 0;
  document.querySelectorAll("[data-engagements]").forEach(function (box) {
    var visible = box.querySelectorAll("li:not([hidden])").length;
    if (!visible) box.hidden = true;
  });
  var strip = document.querySelector("[data-next-event]");
  if (strip) {
    var next = null;
    strip.querySelectorAll("[data-next-item]").forEach(function (el) { if (!next && !isDone(el)) next = el; });
    if (next) { next.hidden = false; strip.hidden = false; }
  }


  /* RSVP forms on "Where I'll be" */
  document.querySelectorAll("[data-rsvp]").forEach(function (panel) {
    var card = panel.closest("[data-event]");
    var openBtn = card && card.querySelector("[data-rsvp-open]");
    var form = panel.querySelector("[data-rsvp-form]");
    var done = panel.querySelector("[data-rsvp-done]");
    var status = panel.querySelector("[data-rsvp-status]");
    var key = "rsvp:" + (card ? card.id : "");
    var markDone = function () { if (openBtn) { openBtn.textContent = "You're on the list"; openBtn.classList.add("is-done"); } };
    try { if (localStorage.getItem(key)) markDone(); } catch (e) {}
    if (openBtn) openBtn.addEventListener("click", function () {
      var show = panel.hidden;
      panel.hidden = !show;
      openBtn.setAttribute("aria-expanded", show ? "true" : "false");
      if (show) { var first = form && form.querySelector("input[name=name]"); if (first && !form.hidden) first.focus(); }
    });
    if (!form) return;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var data = {};
      new FormData(form).forEach(function (v, k) { data[k] = v; });
      if (!String(data.name || "").trim() || !String(data.phone || "").trim()) {
        status.textContent = "Please add your name and a phone or WhatsApp number.";
        status.classList.add("is-error");
        return;
      }
      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true; btn.textContent = "Sending...";
      status.textContent = ""; status.classList.remove("is-error");
      fetch("/api/rsvp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }).then(function (j) { j.status = r.status; return j; }); })
        .then(function (j) {
          if (j.ok) {
            form.hidden = true; done.hidden = false;
            var nm = done.querySelector("[data-rsvp-name]");
            if (nm && data.name) nm.textContent = ", " + String(data.name).trim().split(" ")[0];
            try { localStorage.setItem(key, "1"); } catch (e2) {}
            markDone();
          } else {
            status.textContent = j.error || "Something went wrong. Please try again, or call the number above.";
            status.classList.add("is-error");
            btn.disabled = false; btn.textContent = "Count me in";
          }
        })
        .catch(function () {
          status.textContent = "Couldn't send just now. Please check your connection and try again.";
          status.classList.add("is-error");
          btn.disabled = false; btn.textContent = "Count me in";
        });
    });
  });

  /* Invitation links: /where-ill-be/?rsvp=<event id> opens that event's form */
  (function () {
    var q = new URLSearchParams(location.search);
    var id = q.get("rsvp") || q.get("event") || (location.hash ? decodeURIComponent(location.hash.slice(1)) : "");
    if (!id || !/^[a-z0-9-]+$/.test(id)) return;
    var card = document.getElementById(id);
    if (!card || card.hidden) return;
    var openBtn = card.querySelector("[data-rsvp-open]");
    var panel = card.querySelector("[data-rsvp]");
    if (q.get("rsvp") && openBtn && panel && panel.hidden) openBtn.click();
    setTimeout(function () {
      var target = q.get("rsvp") && panel && !panel.hidden ? panel : card;
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      card.classList.add("is-highlight");
    }, 150);
  })();

  /* Contact form: if no form key is set yet, fall back to the visitor's email app */
  var form = document.querySelector("[data-contact]");
  if (form) {
    form.addEventListener("submit", function (e) {
      var key = form.querySelector('[name="access_key"]');
      if (key && key.value) return; // normal submission to the form service
      e.preventDefault();
      var get = function (n) { var f = form.querySelector('[name="' + n + '"]'); return f ? f.value : ""; };
      var body = [
        "Name: " + get("name"), "Email: " + get("email"), "Phone: " + get("phone"),
        "Organisation: " + get("organisation"), "About: " + get("enquiry_type"),
        "Event date: " + get("event_date"), "Location: " + get("location"), "", get("message")
      ].join("\n");
      var to = (document.querySelector('a[href^="mailto:"]') || {}).href || "mailto:";
      window.location.href = to + "?subject=" + encodeURIComponent("Website enquiry: " + get("enquiry_type")) + "&body=" + encodeURIComponent(body);
    });
  }

  /* Gentle motion: sections rise in as they scroll into view, the highlighted
     word underlines itself, and the header lifts once you scroll.
     Nothing moves for people who turn off animations. */
  (function () {
    var header = document.querySelector(".site-header");
    if (header) {
      var onScroll = function () { header.classList.toggle("is-scrolled", window.scrollY > 8); };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) return;
    document.documentElement.classList.add("motion");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    var sel = ".hero .copy > *, .photo-offset, .head, .head-row, .grid > *, .split > *, .affirmation .text, .affirmation .actions, .affiliations, .featured, .prose > *, .newsletter, .band-dark .wrap > *, .card, .post, section .btn-row, form";
    function prepare(list) {
      var all = Array.prototype.slice.call(list).filter(function (el) { return !el.closest(".site-header, .site-footer, .reveal"); });
      all = all.filter(function (el) { for (var p = el.parentElement; p; p = p.parentElement) if (all.indexOf(p) !== -1) return false; return true; });
      all.forEach(function (el) {
        el.classList.add("reveal");
        var sibs = Array.prototype.filter.call(el.parentNode.children, function (c) { return c.classList.contains("reveal"); });
        var idx = Math.min(sibs.indexOf(el), 5);
        if (idx > 0) el.style.transitionDelay = idx * 80 + "ms";
        io.observe(el);
      });
    }
    window.__reveal = function (list) { prepare(list); };
    prepare(document.querySelectorAll(sel));
    document.querySelectorAll("em.hl").forEach(function (el) { io.observe(el); });
  })();
})();
