// Section places: where a new section can be added to a page from the edit page (Sections).
//
// markSections(html, scope) runs on a page's HTML after its photo spots are marked, and before its wording is keyed.
// A new section goes just below one of the page's own parts: the top of the page (.phead or .hero), or one of its
// <section>s. Each of those gets data-sec="s.help.1a2b3c4d", a fingerprint of the section's id, or else its first
// heading, or else its words, like a wording key: a section added below it stays with it when other parts of the page
// move, and if that heading is rewritten in the code, the edit page says the section needs a new place. (Taea's own
// wording changes don't count: they're applied after this.)
// It returns the HTML and, for the edit page, every place in the order they come on the page, with a description.
//
// bakeSections(html, rows, base, home) runs last and puts the saved sections in, through site/assets/pagesections.js,
// which site.js uses for anything saved since the build.
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { parse, serialize } from "./wording.mjs";
import { partName, firstHeading, partWords, meaningful, hasClass, attrOf, addAttrs } from "./photospots.mjs";

const PS = createRequire(import.meta.url)("./assets/pagesections.js");
const fingerprint = s => crypto.createHash("sha1").update(s).digest("hex").slice(0, 8);
const isTop = el => hasClass(el, "phead", "hero");
const isPart = el => el.tag === "section" || (el.tag === "div" && isTop(el));

export function markSections(html, scope) {
  const root = parse(html), slots = [], seen = {};
  const parts = root.children.filter(c => c.tag && isPart(c));
  parts.forEach((p, i) => {
    const id = attrOf(p, "id"), hd = firstHeading(p), w = partWords(p);
    // with no id, heading or words (a row of photos): what it is and the photos in it, by file name
    const pics = [...serialize(p).matchAll(/<img\b[^>]*\ssrc="[^"]*?([\w.-]+\.\w+)(?:\?[^"]*)?"/g)].map(x => x[1]);
    const seed = id ? "#" + id : hd && meaningful(partWords(hd)) ? partWords(hd) : meaningful(w) ? w : [p.tag, attrOf(p, "class") || "", ...pics].join(" ");
    const base = `s.${scope}.${fingerprint(seed)}`;
    seen[base] = (seen[base] || 0) + 1;
    const k = seen[base] === 1 ? base : `${base}-${seen[base]}`;
    addAttrs(p, ` data-sec="${k}"`);
    const last = i === parts.length - 1 ? " (the end of the page)" : "";
    // a part with no heading or words of its own, like a row of photos: by what's in it, or where it is
    const name = partName(p), what = name !== "the next part of the page" ? name : /<img\b/.test(serialize(p)) ? "the photos" : `part ${i + 1} of the page`;
    slots.push({ k, l: isTop(p) ? `Just below the top of the page${last}` : `Below ${what}${last}` });
  });
  return { html: serialize(root), slots };
}

// Puts saved sections into a page. rows: the page's published page_sections, in order; base: the site's base path;
// home: the site's own address (its links open in the same tab).
export function bakeSections(html, rows, base = "/", home = "") {
  if (!rows.length) return html;
  const root = parse(html), at = PS.plan(rows);
  for (const [k, list] of at) {
    const i = root.children.findIndex(c => c.tag && attrOf(c, "data-sec") === k);
    if (i < 0) continue;
    root.children.splice(i + 1, 0, ...list.map(r => PS.html(r, base, home)).filter(Boolean).map(raw => ({ raw })));
  }
  return serialize(root);
}
