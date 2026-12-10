/* Sections added to the pages from the edit page (the page_sections table): a small label, a heading, the words, a
   photo beside them and buttons that link somewhere. Each goes just below the top of its page or just below one of the
   page's sections (site/sectionspots.mjs marks those places, data-sec="s.page.1a2b3c4d").
   The build (site/build.mjs) puts the saved sections into each page, and site.js puts in anything saved since; both
   draw them from here, so they match. Every word from the database is escaped, links must be http(s), and a photo is an
   https link or one that came with the site (through PagePhotos, which also frames it). */
(function () {
  const PP = typeof module === "object" && module.exports ? require("./pagephotos.js") : window.PagePhotos;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // http(s) only, and never "https://someone@site" (an email typed into a link box)
  const link = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && !x.username && !x.password ? x.href : ""; } catch { return ""; } };

  // The words: a blank line starts a new paragraph, and a line starting "## " is a smaller heading with the lines under
  // it as its text (the same as a Twin Squawk post).
  const words = s => String(s || "").trim().split(/\n\s*\n/).map(b => {
    const [first, ...rest] = b.trim().split("\n"), head = /^##\s/.test(first) ? `<h3>${esc(first.replace(/^##\s+/, ""))}</h3>` : "";
    const text = (head ? rest : [first, ...rest]).join("\n").trim();
    return head + (text ? `<p>${esc(text).replace(/\n/g, "<br>")}</p>` : "");
  }).join("");

  // One section, or "" if it has no heading. base: the site's base path. home: the site's own address, so its links
  // open in the same tab; links elsewhere open in a new one.
  function html(row, base = "/", home = "") {
    const heading = String(row.heading || "").trim();
    if (!heading) return "";
    const links = (Array.isArray(row.links) ? row.links : []).map(l => ({ url: link(l && l.url), label: String((l && l.label) || "").trim() })).filter(l => l.url);
    const own = u => !!home && u.startsWith(home);
    const buttons = links.length ? `<div class="btns">${links.map((l, i) => `<a class="btn ${i ? "ghost" : "royal"}" href="${esc(l.url)}"${own(l.url) ? "" : ' target="_blank" rel="noopener"'}>${esc(l.label || l.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}${own(l.url) ? "" : ' <span class="ext" aria-hidden="true">↗</span>'}</a>`).join("")}</div>` : "";
    const body = String(row.body || "").trim();
    const text = (row.eyebrow ? `<p class="eyebrow">${esc(row.eyebrow)}</p>` : "") + `<h2 class="h2">${esc(heading)}</h2>`
      + (body ? `<div class="addsec-words">${words(body)}</div>` : "") + buttons;
    const src = PP ? PP.src(row.photo_url, base) : "";
    const css = src && PP ? PP.frameCSS(row.photo_frame) : "";
    const fig = src ? `<figure class="photo"><img src="${esc(src)}" alt="${esc(row.photo_alt || "")}"${css ? ` style="${esc(css)}"` : ""} loading="lazy" decoding="async"></figure>` : "";
    const left = row.photo_side === "left";
    const inner = fig ? `<div class="split${left ? " photo-left" : ""}">${left ? fig : ""}<div>${text}</div>${left ? "" : fig}</div>` : text;
    return `<section class="addsec" data-ps="${esc(row.id)}" data-edit="sections:${esc(row.id)}" data-edit-name="${esc(heading)}"><div class="wrap">${inner}</div></section>`;
  }

  // Rows (already in order) by the place they go: place → [rows].
  function plan(rows) {
    const at = new Map();
    for (const r of rows) { if (!at.has(r.spot)) at.set(r.spot, []); at.get(r.spot).push(r); }
    return at;
  }

  // What's saved for a page, in short, so site.js can tell whether the built page already has it.
  const stamp = rows => rows.map(r => `${r.id}@${r.updated_at}`).sort().join(" ");

  // what the build and site.js read of each section
  const COLUMNS = "id,page,spot,eyebrow,heading,body,photo_url,photo_frame,photo_alt,photo_side,links,updated_at";

  const api = { html, plan, stamp, words, COLUMNS };
  if (typeof module === "object" && module.exports) module.exports = api; else window.PageSections = api;
})();
