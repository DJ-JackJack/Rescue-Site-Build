#!/usr/bin/env node
// Builds the public site into _site/. No dependencies: run `node site/build.mjs`.
//
// Each file in site/pages/ starts with a one-line JSON header in an HTML comment:
//   <!--{"title":"Shelter Goals","description":"...","nav":"goals","path":"shelter-goals/"}-->
// Add "noindex":true to keep a page out of search engines and the sitemap while it's on the shelf (Send a Photo, for
// now); it's still built and works for anyone with its address.
// The rest of the file is the page body. site/layout.html wraps it with the header,
// menu and footer. In any file, {{base}} becomes the site's root URL and
// {{asset:name}} becomes a cache-busted link to site/assets/name, and {{owner}} / {{owner_first}}
// become her published name (see OWNER below). {{patreon}} and {{if:patreon}}: see LINKS below.
//
// site/edit.html is the private edit page, written to /edit/. It gets the same {{base}}/{{asset:}} filling,
// plus {{config}}: the public settings and every piece of wording on the site, for its Page wording screen.
//
// Wording: every text on the pages gets a key (site/wording.mjs), and wording saved from the edit page (the
// site_text table) is built into the pages, so link previews and search engines see it and nothing flickers.
// site.js also applies anything saved since the last build; the deploy workflow rebuilds nightly to catch up.
//
// Settings (environment variables):
//   SITE_BASE      root path the site is served from. "/Rescue-Site-Build/" on GitHub Pages
//                  today, "/" once a custom domain is set. Default "/".
//   SITE_URL       the site's full address, for link previews and the sitemap. The deploy workflow passes
//                  GitHub Pages' address, which follows a custom domain once one is set.
//   SITE_PREVIEW   "1" (default) = not launched: hidden from search engines, shows a preview banner.
//                  "0" = launched.
//   SITE_TEXT_FILE a JSON file of saved wording ({"key": "words"}) to build with instead of reading site_text,
//                  for tests ({} builds the pages' own words).
//   PAGE_PHOTOS_FILE a JSON file of page_photos rows to build with instead of reading the table, for tests.
//   ARTICLES_FILE  a JSON file of Twin Squawk posts to build with instead of reading the live ones, for tests.
//   PAGE_SECTIONS_FILE a JSON file of page_sections rows to build with instead of reading the table, for tests.
//   SUPPORTERS_FILE a JSON file of supporters rows, for tests: an empty list builds the site as if nobody is on the
//                  Supporters page yet, so the links to it are left out.
//
// Photos added to the pages (page_photos) are built in the same way: site/photospots.mjs marks every spot a photo
// can go, the edit page gets the list, and saved photos are put in. site.js puts in anything saved since.
// Sections added to the pages (page_sections) are the same: site/sectionspots.mjs marks every place one can go (below
// the top of the page and below each of its sections), and site/assets/pagesections.js draws them.
//
// Every live Twin Squawk post gets a page of its own, /twin-squawk/<slug>/ (site/posts.mjs): the Twin Squawk page with
// that post open, and its headline, summary and photo for link previews. twin-squawk/stamp.txt says which posts the
// pages were built from, so tools/posts-changed.mjs can tell when a post has gone live or changed since.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { annotate, blockHTML, esc as escText, scriptPhrases } from "./wording.mjs";
import { markSpots, bakePhotos } from "./photospots.mjs";
import { markSections, bakeSections } from "./sectionspots.mjs";
import { livePosts, SLUG, anySupporters, siteStamp } from "./posts.mjs";
import { createRequire } from "node:module";

const SRC = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SRC, "..");
const OUT = path.join(ROOT, "_site");
const BASE = ("/" + (process.env.SITE_BASE || "/").replace(/^\/+|\/+$/g, "") + "/").replace("//", "/");
const PREVIEW = process.env.SITE_PREVIEW !== "0";
// GitHub gives the address as http:// until "Enforce HTTPS" is ticked; the site is always meant to be https://.
const SITE_URL = (process.env.SITE_URL || "https://dj-jackjack.github.io" + BASE).replace(/\/+$/, "").replace(/^http:\/\/(?!localhost|127\.)/, "https://") + "/";

// The name she publishes under (a pen name). Change it here and every page follows.
const OWNER = { full: "Taea Whelan", first: "Taea" };
// Her pages elsewhere, used in links on the site. {{patreon}} is the address; anything marked {{if:patreon}} stays
// hidden while it's empty, so the Patreon buttons appear on their own once it's filled in.
const LINKS = { patreon: "https://www.patreon.com/TerrorTwyns" };

// The database's address and publishable key, kept in site/supabase.json for the build, the backup and the
// keep-awake job. Public on purpose: the publishable key can only read published rows and call submit_message.
const SUPABASE = JSON.parse(fs.readFileSync(path.join(SRC, "supabase.json"), "utf8"));
const CONFIG = {
  base: BASE,
  ownerFirst: OWNER.first,
  supabaseUrl: SUPABASE.url,
  supabaseKey: SUPABASE.key,
};

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Wording saved from the edit page. If it can't be read, the pages are built with their own words, and
// site.js still puts the saved wording in when the page loads.
async function savedWording() {
  let rows;
  if (process.env.SITE_TEXT_FILE) rows = Object.entries(JSON.parse(fs.readFileSync(process.env.SITE_TEXT_FILE, "utf8"))).map(([key, body]) => ({ key, body }));
  else {
    try {
      const r = await fetch(`${CONFIG.supabaseUrl}/rest/v1/site_text?select=key,body`, { headers: { apikey: CONFIG.supabaseKey }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`status ${r.status}`);
      rows = await r.json();
    } catch (e) {
      console.warn(`! saved wording not loaded (${e.message}); building with the pages' own words`);
      rows = [];
    }
  }
  return Object.fromEntries(rows.filter(r => typeof r.body === "string" && r.body.trim()).map(r => [r.key, r.body.trim()]));
}
const saved = await savedWording();

// Photos added to the pages from the edit page, shown ones only. Like the wording: if they can't be read, the pages
// are built without them, and site.js still puts them in.
const PP = createRequire(import.meta.url)("./assets/pagephotos.js");
async function savedPhotos() {
  if (process.env.PAGE_PHOTOS_FILE) return JSON.parse(fs.readFileSync(process.env.PAGE_PHOTOS_FILE, "utf8"));
  try {
    const r = await fetch(`${CONFIG.supabaseUrl}/rest/v1/page_photos?select=id,page,spot,layout,shape,photos,caption,updated_at&order=sort.asc,created_at.asc`, { headers: { apikey: CONFIG.supabaseKey }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`status ${r.status}`);
    return await r.json();
  } catch (e) {
    console.warn(`! page photos not loaded (${e.message}); building without them`);
    return [];
  }
}
const photoRows = await savedPhotos();

// Sections added to the pages from the edit page, shown ones only. Like the photos: if they can't be read, the pages
// are built without them, and site.js still puts them in.
const PS = createRequire(import.meta.url)("./assets/pagesections.js");
async function savedSections() {
  if (process.env.PAGE_SECTIONS_FILE) return JSON.parse(fs.readFileSync(process.env.PAGE_SECTIONS_FILE, "utf8"));
  try {
    const r = await fetch(`${CONFIG.supabaseUrl}/rest/v1/page_sections?select=${PS.COLUMNS}&order=sort.asc,created_at.asc`, { headers: { apikey: CONFIG.supabaseKey }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`status ${r.status}`);
    return await r.json();
  } catch (e) {
    console.warn(`! page sections not loaded (${e.message}); building without them`);
    return [];
  }
}
const sectionRows = await savedSections();

// Whether anyone is on the Supporters page. Until someone is, the links to it are left out of the menu, the footer and
// Behind the Scenes (the page stays, for anyone with its address). If it can't be read, the links stay.
async function supportersShown() {
  if (process.env.SUPPORTERS_FILE) return JSON.parse(fs.readFileSync(process.env.SUPPORTERS_FILE, "utf8")).length > 0;
  try { return await anySupporters(CONFIG.supabaseUrl, CONFIG.supabaseKey); }
  catch (e) { console.warn(`! supporters not loaded (${e.message}); keeping the links to their page`); return null; }
}
const haveSupporters = await supportersShown();
const dropSupporterLinks = html => html.replace(/<(li|p)\b[^>]*>\s*<a\b[^>]*\bdata-supporters-link\b[^>]*>[\s\S]*?<\/a>\s*<\/\1>/g, "");

// The live Twin Squawk posts. If they can't be read, the posts get no pages of their own this time (their addresses
// still open them on the Twin Squawk page), and the stamp says so, so the next check builds them.
async function posts() {
  if (process.env.ARTICLES_FILE) return JSON.parse(fs.readFileSync(process.env.ARTICLES_FILE, "utf8")).filter(p => SLUG.test(p.slug || ""));
  try { return await livePosts(CONFIG.supabaseUrl, CONFIG.supabaseKey); }
  catch (e) { console.warn(`! Twin Squawk posts not loaded (${e.message}); building without their own pages`); return null; }
}
const postRows = await posts();
// A post's own page is the Twin Squawk page with that post open, so its main heading (h1) is the post's title, for
// Google and screen readers: the post's heading in the reader becomes the h1, already filled in, and the page's own
// "News from the flock." stays on the page looking just the same (class ph1) but is no longer the main heading.
function postBody(html, p) {
  const out = html.replace(/<h1(\s[^>]*)?>([\s\S]*?)<\/h1>/, (m, a = "", inner) => `<p class="ph1"${a}>${inner}</p>`)
    .replace('<h2 id="sqname"></h2>', () => `<h1 id="sqname">${escText(p.title)}</h1>`);
  if ((out.match(/<h1[\s>]/g) || []).length !== 1 || !out.includes('<h1 id="sqname">')) throw new Error("twin-squawk.html: a post's page needs the page's <h1> and the reader's <h2 id=\"sqname\"></h2>");
  return out;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// assets, with a short content hash for cache-busting
const assetDir = path.join(SRC, "assets");
const hashes = {};
fs.cpSync(assetDir, path.join(OUT, "assets"), { recursive: true });
for (const f of fs.readdirSync(assetDir, { recursive: true })) {
  const p = path.join(assetDir, f);
  if (fs.statSync(p).isFile()) hashes[f.split(path.sep).join("/")] = crypto.createHash("sha1").update(fs.readFileSync(p)).digest("hex").slice(0, 8);
}

function fill(html) {
  return html
    .replace(/\{\{asset:([^}]+)\}\}/g, (_, name) => {
      if (!hashes[name]) throw new Error(`missing asset: ${name}`);
      return `${BASE}assets/${name}?v=${hashes[name]}`;
    })
    .replace(/\{\{base\}\}/g, BASE)
    .replace(/\{\{owner\}\}/g, OWNER.full)
    .replace(/\{\{owner_first\}\}/g, OWNER.first)
    .replace(/\{\{if:(\w+)\}\}/g, (_, k) => (LINKS[k] ? "" : "hidden"))
    .replace(/\{\{(patreon)\}\}/g, (_, k) => esc(LINKS[k] || "#"));
}

// Wording marked data-text="key" data-label="..." can be changed from the edit page. The page's own words
// are the default, handed to the edit page as plain text ("## " starts a heading, a blank line a paragraph).
const decode = s => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
// Returns the HTML with any saved wording built in, and fills in the block's entry in items. again: the same page
// built once more (a Twin Squawk post's own page), so its wording is already listed.
const blockKeys = new Set();
function collectText(html, page, items, again = false) {
  return html.replace(/(<(p|div)\b[^>]*\bdata-text="([^"]+)"[^>]*\bdata-label="([^"]+)"[^>]*>)([\s\S]*?)(<\/\2>)/g, (all, open, tag, key, label, inner, close) => {
    if (tag === "div" && /<div\b/.test(inner)) throw new Error(`${page}: data-text block "${key}" can't contain another <div>`);
    const text = tag === "p" ? decode(inner)
      : [...inner.matchAll(/<(h2|p)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(([, t, s]) => (t === "h2" ? "## " : "") + decode(s)).join("\n\n");
    if (!again) {
      if (blockKeys.has(key)) throw new Error(`${page}: data-text key "${key}" is used twice`);
      blockKeys.add(key);
      const item = items.find(i => i.key === key);
      if (!item) throw new Error(`${page}: data-text block "${key}" wasn't found in the page's wording`);
      Object.assign(item, { kind: tag === "div" ? "A few paragraphs" : "Paragraph", label: decode(label), multi: tag === "div", text });
    }
    return saved[key] ? open.replace(/>$/, ` data-text-orig="${escText(text)}">`) + blockHTML(saved[key], tag === "p") + close : all;
  });
}

// Link previews (Facebook, texts, TikTok bio links): each page's title and description, and a share image
// from assets/share/ named after the page (willow-woods.jpg), or default.jpg.
const pageUrls = [], pageNames = []; // pageNames: for the edit page's Visitors screen
// A Twin Squawk post (post: { photo: {src, alt, w, h}, time }) is an article with its own photo, when it has one.
function social(meta, title, description, post) {
  const url = SITE_URL + (meta.path === "404" ? "" : meta.path || "");
  const name = (meta.path || "").replace(/\/$/, "");
  const img = hashes[`share/${name}.jpg`] ? `share/${name}.jpg` : "share/default.jpg", photo = post?.photo;
  return [
    meta.path === "404" ? "" : `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:site_name" content="TheTerr0rTw!ns">`,
    `<meta property="og:type" content="${post ? "article" : "website"}">`,
    `<meta property="og:title" content="${escText(title)}">`,
    `<meta property="og:description" content="${escText(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    photo ? `<meta property="og:image" content="${esc(photo.src)}">` : `<meta property="og:image" content="${esc(SITE_URL + "assets/" + img + "?v=" + hashes[img])}">`,
    photo ? (photo.w > 0 && photo.h > 0 ? `<meta property="og:image:width" content="${photo.w}"><meta property="og:image:height" content="${photo.h}">` : "")
      : `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${escText(photo ? photo.alt || title : "Snapshots of animals from TheTerr0rTw!ns")}">`,
    post?.time ? `<meta property="article:published_time" content="${esc(post.time)}">` : "",
    `<meta name="twitter:card" content="summary_large_image">`,
  ].filter(Boolean).join("\n");
}
// A post's photo for its link preview: the cover, else the first photo in its gallery. Photos are on https:// (the
// database's photo storage) or in the site's own assets/photos/.
const httpsUrl = u => { try { const x = u && new URL(String(u), SITE_URL); return x?.protocol === "https:" || x?.href.startsWith(SITE_URL) ? x.href : ""; } catch { return ""; } };
function postPhoto(p) {
  if (httpsUrl(p.photo_url)) return { src: httpsUrl(p.photo_url), alt: p.photo_alt || "" };
  const g = (Array.isArray(p.photos) ? p.photos : []).find(x => httpsUrl(x?.url));
  return g ? { src: httpsUrl(g.url), alt: g.alt || "", w: Number(g.w) || 0, h: Number(g.h) || 0 } : null;
}
// what a link preview says about a post: its summary, else the start of the post (without "## " headings)
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);
const postBlurb = p => clip((p.summary || String(p.body || "").split(/\n\s*\n/).map(b => b.replace(/^##\s.*(\n|$)/, "")).join(" ")).replace(/\s+/g, " ").trim(), 200);

// The phrases site.js writes as pages load (labels, empty lists, form replies), from its t("js.key", "...") calls, and
// the Alliance games' own (games.js, keys starting js.games.) and the birds' (birds.js, js.birds.). Saved versions go to every page in window.SITE.t, so
// they're right from the start.
const phrases = new Map([...scriptPhrases(fs.readFileSync(path.join(SRC, "assets", "site.js"), "utf8")),
  ...scriptPhrases(fs.readFileSync(path.join(SRC, "assets", "games.js"), "utf8"), "games.js"),
  ...scriptPhrases(fs.readFileSync(path.join(SRC, "assets", "birds.js"), "utf8"), "birds.js")]);
const scriptItems = [...phrases].map(([key, text]) => ({ key, scope: "js", kind: "Written by the site as the page loads", text }));
const scriptSaved = Object.fromEntries([...phrases.keys()].filter(k => saved[k]).map(k => [k, saved[k]]));

// The shared header, menu, footer and contact form are one set of wording for every page ("all").
const layoutItems = [];
const layout = annotate(fill(fs.readFileSync(path.join(SRC, "layout.html"), "utf8")), "all", saved, layoutItems);
const pagesDir = path.join(SRC, "pages");
const built = [], pageItems = [], areas = [], spots = {}, pics = {}, slots = {};
for (const file of fs.readdirSync(pagesDir).filter(f => f.endsWith(".html")).sort()) {
  const raw = fs.readFileSync(path.join(pagesDir, file), "utf8");
  const m = raw.match(/^<!--(\{.*?\})-->\n/);
  if (!m) throw new Error(`${file}: first line must be a <!--{json}--> header`);
  const meta = JSON.parse(m[1]);
  const scope = meta.path === "404" ? "404" : (meta.path || "").replace(/\/$/, "") || "home";
  const page = "/" + (meta.path === "404" ? "404.html" : meta.path || "");
  // title and description, for the browser tab, search results and link previews
  const tab = meta.title === "Home" ? "TheTerr0rTw!ns · Rescue, education and dog day outs" : `${fill(meta.title)} · TheTerr0rTw!ns`;
  const items = [
    { key: `p.${scope}.title`, scope, kind: "Page title (browser tab, Google and link previews)", text: tab },
    { key: `p.${scope}.description`, scope, kind: "Page description (Google and link previews)", text: fill(meta.description || "") },
  ];
  const title = saved[items[0].key] || tab, description = saved[items[1].key] || items[1].text;
  const preview = saved[items[0].key] || (meta.title === "Home" ? "TheTerr0rTw!ns" : tab);
  const marked = markSpots(fill(raw.slice(m[0].length)), scope);
  const placed = scope === "404" ? { html: marked.html, slots: [] } : markSections(marked.html, scope);
  if (scope !== "404") { spots[scope] = marked.spots; pics[scope] = marked.pics; slots[scope] = placed.slots; }
  const photos = photoRows.filter(r => r.page === scope), sections = scope === "404" ? [] : sectionRows.filter(r => r.page === scope);
  const body = bakeSections(bakePhotos(annotate(placed.html, scope, saved, items), photos, BASE), sections, BASE, SITE_URL);
  const squawk = scope === "twin-squawk" && postRows ? postRows : [];
  const site = { ...CONFIG, page: "/" + (meta.path === "404" ? "404" : meta.path || ""), scope, t: scriptSaved, pp: PP.stamp(photos), ps: PS.stamp(sections), ...(saved[items[0].key] ? { titleOrig: tab } : {}),
    ...(scope === "twin-squawk" ? { posts: squawk.map(p => p.slug) } : {}) };
  const make = (title, description, socialTags, site, content = body) => {
    let html = layout
      .replace("{{title}}", escText(title))
      .replace("{{description}}", escText(description))
      .replace("{{robots}}", PREVIEW || meta.noindex ? '<meta name="robots" content="noindex, nofollow">' : "")
      .replace("{{social}}", () => socialTags)
      .replace("{{preview}}", PREVIEW ? '<div class="preview" role="note"><b>PREVIEW</b> · This site isn\'t launched yet.</div>' : "")
      .replace("{{config}}", () => `<script>window.SITE=${JSON.stringify(site).replace(/</g, "\\u003c")};</script>`)
      .replace("{{bodyclass}}", esc(meta.bodyclass || ""))
      .replace("{{content}}", () => content);
    if (haveSupporters === false) html = dropSupporterLinks(html);
    if (meta.nav) html = html.replaceAll(`data-nav="${meta.nav}"`, `data-nav="${meta.nav}" aria-current="page"`);
    const left = html.match(/\{\{[^}]*\}\}/);
    if (left) throw new Error(`${file}: unfilled placeholder ${left[0]}`);
    return html;
  };
  let html = collectText(make(title, description, social(meta, preview, description), site), page, items);
  pageItems.push(...items);
  areas.push({ scope, title: meta.title === "Home" ? "Home" : fill(meta.title), path: meta.path === "404" ? null : "/" + (meta.path || "") });
  const outFile = meta.path === "404" ? path.join(OUT, "404.html") : path.join(OUT, meta.path || "", "index.html");
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, html);
  built.push("/" + (meta.path === "404" ? "404.html" : meta.path || ""));
  if (meta.path !== "404") { if (!meta.noindex) pageUrls.push(SITE_URL + (meta.path || "")); pageNames.push({ path: "/" + (meta.path || ""), title: fill(meta.title) }); }
  // each live Twin Squawk post: this page with that post open, and the post's own link preview
  for (const p of squawk) {
    const at = `${meta.path}${p.slug}/`, blurb = postBlurb(p) || description;
    const own = make(`${p.title} · TheTerr0rTw!ns`, blurb, social({ ...meta, path: at }, p.title, blurb, { photo: postPhoto(p), time: p.publish_at || p.created_at }), { ...site, page: "/" + at, post: p.slug }, postBody(body, p));
    fs.mkdirSync(path.join(OUT, at), { recursive: true });
    fs.writeFileSync(path.join(OUT, at, "index.html"), collectText(own, "/" + at, items, true));
    built.push("/" + at);
    pageUrls.push(SITE_URL + at);
    pageNames.push({ path: "/" + at, title: `Twin Squawk: ${p.title}` });
  }
  if (scope === "twin-squawk") fs.writeFileSync(path.join(OUT, meta.path, "stamp.txt"), (postRows ? siteStamp(postRows, haveSupporters) : "not loaded") + "\n");
}

// the edit page (/edit/): its own page, not linked from the site, never indexed
{
  // every piece of wording, page by page (homepage first, the page-not-found page last), then the shared parts
  const order = a => (a.scope === "home" ? -1 : a.scope === "404" ? 1 : 0);
  areas.sort((a, b) => order(a) - order(b));
  areas.push({ scope: "all", title: "On every page (menu, footer and contact form)", path: "/" }, { scope: "js", title: "Messages and labels the site writes", path: null });
  const textDefaults = areas.flatMap(a => (a.scope === "all" ? layoutItems : a.scope === "js" ? scriptItems : pageItems.filter(i => i.scope === a.scope)));
  const cfg = JSON.stringify({ ...CONFIG, siteUrl: SITE_URL, pages: pageNames, areas, textDefaults, spots, pics, slots }).replace(/</g, "\\u003c");
  let html = fill(fs.readFileSync(path.join(SRC, "edit.html"), "utf8")).replace("{{config}}", () => cfg);
  const left = html.match(/\{\{[^}]*\}\}/);
  if (left) throw new Error(`edit.html: unfilled placeholder ${left[0]}`);
  fs.mkdirSync(path.join(OUT, "edit"), { recursive: true });
  fs.writeFileSync(path.join(OUT, "edit", "index.html"), html);
  const sw = fill(fs.readFileSync(path.join(SRC, "edit-sw.js"), "utf8")); // notifications; must sit in /edit/ to look after it
  if (/\{\{[^}]*\}\}/.test(sw)) throw new Error("edit-sw.js: unfilled placeholder");
  fs.writeFileSync(path.join(OUT, "edit", "sw.js"), sw);
  fs.writeFileSync(path.join(OUT, "edit", "manifest.webmanifest"), JSON.stringify({
    name: "TheTerr0rTw!ns site editor", short_name: "Site editor", start_url: "./", scope: "./", display: "standalone",
    background_color: "#FBF8FF", theme_color: "#352262",
    icons: [192, 512].map(s => ({ src: `${BASE}assets/icon-${s}.png?v=${hashes[`icon-${s}.png`]}`, sizes: `${s}x${s}`, type: "image/png", purpose: "any" })),
  }, null, 2));
  built.push("/edit/ (private)");
}

fs.writeFileSync(path.join(OUT, ".nojekyll"), "");
fs.cpSync(path.join(SRC, "root"), OUT, { recursive: true }); // favicon.ico for the domain root
// Pages that moved: their old address forwards to the new one, keeping anything after "?". These aren't in the
// sitemap, so search engines drop the old address.
const MOVED = { "spotlight/": "stories/#spotlight" };
for (const [from, to] of Object.entries(MOVED)) {
  const target = BASE + to, [where, hash] = to.split("#");
  fs.mkdirSync(path.join(OUT, from), { recursive: true });
  fs.writeFileSync(path.join(OUT, from, "index.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>This page moved · TheTerr0rTw!ns</title><meta name="robots" content="noindex">
<link rel="canonical" href="${esc(SITE_URL + where)}">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
<script>location.replace(${JSON.stringify(BASE + where).replace(/</g, "\\u003c")} + location.search${hash ? ` + ${JSON.stringify("#" + hash)}` : ""});</script>
</head><body><p>This page moved. <a href="${esc(target)}">Go to its new home</a>.</p></body></html>
`);
}
fs.writeFileSync(path.join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pageUrls.map(u => `  <url><loc>${esc(u)}</loc></url>`).join("\n")}\n</urlset>\n`);
if (!PREVIEW) fs.writeFileSync(path.join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: ${BASE}edit/\nSitemap: ${SITE_URL}sitemap.xml\n`);
else fs.writeFileSync(path.join(OUT, "robots.txt"), "User-agent: *\nDisallow: /\n");

console.log(`built ${built.length} pages into _site/ (base ${BASE}${PREVIEW ? ", preview" : ", launched"})`);
for (const b of built) console.log("  " + b);
