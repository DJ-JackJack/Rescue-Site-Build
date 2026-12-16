// Checks what the build (site/build.mjs) bakes into the pages: wording saved on the edit page, photos and sections
// added to the pages, a page of its own for each Twin Squawk post with its link preview, the sitemap, and preview mode
// versus launched. It builds _site several times, then once more as the other tests expect it, so run it first:
//   node tests/build.test.mjs
// Prints PASS or FAIL for each check, and exits 1 if any failed.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ok, report, XSS } from "./fake-supabase.mjs";

const ROOT = new URL("..", import.meta.url).pathname, OUT = path.join(ROOT, "_site");
const FIX = name => path.join(ROOT, "tests", "fixtures", name);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tt-build-"));
const json = (name, data) => { const f = path.join(tmp, name); fs.writeFileSync(f, JSON.stringify(data)); return f; };
const read = p => fs.readFileSync(path.join(OUT, p), "utf8");
const exists = p => fs.existsSync(path.join(OUT, p));
function build(env) {
  return execFileSync(process.execPath, [path.join(ROOT, "site", "build.mjs")], { cwd: ROOT, env: { ...process.env, SITE_BASE: "/", ...env }, encoding: "utf8" });
}
// SUPPORTERS_FILE: someone on the Supporters page, so the links to it stay (the launched build below has nobody)
const plain = { SITE_TEXT_FILE: FIX("no-wording.json"), PAGE_PHOTOS_FILE: FIX("none.json"), ARTICLES_FILE: FIX("none.json"), PAGE_SECTIONS_FILE: FIX("none.json"), SUPPORTERS_FILE: FIX("supporters.json") };

// ---------- a plain preview build: the pages' own words ----------
const out = build(plain);
const said = (out.match(/built \d+ pages into _site\/[^\n]*/) || [""])[0];
ok(/\(base \/, preview\)/.test(said), "the build runs and says how many pages: " + said);
const pages = read("sitemap.xml").match(/<loc>[^<]+<\/loc>/g).map(l => l.replace(/<\/?loc>/g, "").replace(/^https?:\/\/[^/]+/, ""));
ok(pages.length >= 20 && pages.includes("/") && pages.includes("/fan-art/") && pages.includes("/animal-guardian-alliance/"), `the sitemap lists every page (${pages.length})`);
ok(!pages.some(p => p.startsWith("/edit")), "the edit page isn't in the sitemap");
const home = read("index.html");
ok(/<meta name="robots" content="noindex, nofollow">/.test(home) && /PREVIEW/.test(home) && read("robots.txt").includes("Disallow: /"), "a preview build keeps search engines out and says PREVIEW");
ok((home.match(/data-supporters-link/g) || []).length >= 2 && /data-supporters-link/.test(read("behind-the-scenes/index.html")), "with someone on the Supporters page, the menu, footer and Behind the Scenes link to it");
ok(/aria-label="The Terror Twins with [^"]+, home"/.test(home) && /aria-label="The Terror Twins, home"/.test(home), "the header and footer names say what they are to screen readers");
ok(/<meta name="description" content="[^"]*\(TheTerr0rTw!ns, the Terror Twins Flock\)/.test(home), "the home page's description has every name people search for her by");
const editHtml = read("edit/index.html");
ok(/noindex/.test(editHtml) && exists("edit/sw.js") && exists("edit/manifest.webmanifest"), "the edit page is built, hidden from search engines, with its app files");
// every page: the config can't be broken out of, and every file it points to is there
const missing = [], unsafe = [];
for (const p of pages) {
  const html = read(path.join(p, "index.html"));
  const cfg = (html.match(/<script>window\.SITE=(.*?);<\/script>/) || [])[1] || "";
  if (!cfg || cfg.includes("<")) unsafe.push(p);
  for (const [, ref] of html.matchAll(/(?:href|src)="(\/(?!\/)[^"#?]*)/g)) {
    const f = ref.endsWith("/") ? ref + "index.html" : ref;
    if (!exists(decodeURIComponent(f)) && !missing.includes(ref)) missing.push(ref);
  }
}
ok(!unsafe.length, "every page's settings are there, with no raw < in them" + (unsafe.length ? ": " + unsafe.join(", ") : ""));
ok(!missing.length, "every file a page links to is in the build" + (missing.length ? ": " + missing.slice(0, 10).join(", ") : ""));
const wordKey = (home.match(/data-text="([^"]+)"/) || [])[1];
const blockKey = (read("about/index.html").match(/<div[^>]*data-text="([^"]+)"/) || [])[1]; // a block of paragraphs
const spotKey = (read("supporters/index.html").match(/data-b="([^"]+)"/) || [])[1];
ok(!!wordKey && !!blockKey && !!spotKey, `found wording (${wordKey}, ${blockKey}) and a photo spot (${spotKey}) to build with`);
// places a section can go: below the top of the page and below each of its sections, listed for the edit page
const bts = read("behind-the-scenes/index.html"), secKeys = [...bts.matchAll(/data-sec="([^"]+)"/g)].map(m => m[1]);
const editCfg = JSON.parse(editHtml.match(/<script type="application\/json" id="config">([\s\S]*?)<\/script>/)[1]);
const btsSlots = editCfg.slots?.["behind-the-scenes"] || [];
ok(secKeys.length === 3 && secKeys.every(k => /^s\.behind-the-scenes\.[0-9a-f]{8}$/.test(k)) && btsSlots.map(x => x.k).join() === secKeys.join(),
  "Behind the Scenes has 3 places for a new section, and the edit page lists them in order: " + secKeys.join(", "));
ok(btsSlots[0]?.l === "Just below the top of the page" && /^Below the part starting “A series of coloring books for kids\.”$/.test(btsSlots[1]?.l) && /\(the end of the page\)$/.test(btsSlots[2]?.l),
  "each place is described: " + btsSlots.map(x => x.l).join(" | "));
ok(!/data-sec=/.test(read("404.html")) && !editCfg.slots?.["404"], "the page-not-found page has none");

// ---------- a launched build, with saved wording, a photo on a page and two posts ----------
const wording = json("wording.json", {
  [wordKey]: "First paragraph " + XSS + "\nnext line",
  [blockKey]: "One paragraph\n\n## A new heading\n\nAnother paragraph",
  "js.goal.shelter": "the rescue " + XSS,
  "p.home.title": "A brand new title",
});
const photos = json("photos.json", [{ id: "pp1", page: "supporters", spot: "after:" + spotKey, layout: "full", shape: "original", caption: "A caption " + XSS,
  photos: [{ url: "assets/photos/dog-tyce.jpg", alt: "A dog " + XSS, w: 800, h: 600 }], updated_at: "2026-11-01T00:00:00Z" }]);
const posts = json("posts.json", [
  { id: "sq1", slug: "rocket-goes-to-the-beach", title: "Rocket goes to the beach " + XSS, summary: "A first look at the ocean.", body: "He was shy.", photo_url: "assets/photos/dog-tyce.jpg", photo_frame: null, photo_alt: "Rocket", photos: [], videos: [], links: [], publish_at: null, created_at: "2026-11-10T12:00:00Z", updated_at: "2026-11-10T12:00:00Z" },
  { id: "sq2", slug: "no-photo-post", title: "No photo", summary: null, body: "Words only.", photo_url: null, photo_frame: null, photo_alt: null, photos: [], videos: [], links: [], publish_at: "2026-11-12T12:00:00Z", created_at: "2026-11-11T12:00:00Z", updated_at: "2026-11-12T12:00:00Z" },
  { id: "sq3", slug: "../escape", title: "Bad address", summary: null, body: "x", photo_url: null, photos: [], videos: [], links: [], publish_at: null, created_at: "2026-11-11T12:00:00Z" },
]);
const S = (id, more) => ({ id, page: "behind-the-scenes", spot: secKeys[1], eyebrow: null, heading: "Section " + id, body: null, photo_url: null, photo_frame: null, photo_alt: null,
  photo_side: "right", links: [], updated_at: "2026-12-10T00:00:00Z", ...more });
const sections = json("sections.json", [
  S("ps1", { eyebrow: "In the works " + XSS, heading: "Getting the yard ready " + XSS, body: "First " + XSS + "\n\n## Next up\nFencing", photo_url: "assets/photos/dog-tyce.jpg", photo_alt: "A dog " + XSS, photo_side: "left",
    links: [{ label: "Day outs", url: "https://example.org/sniffari/" }, { label: "Elsewhere", url: "https://elsewhere.example.com/" }, { label: "Bad", url: "javascript:alert(1)" }] }),
  S("ps2", { heading: "Second in the same place" }),
  S("ps3", { spot: secKeys[0], heading: "Under the top" }),
  S("ps4", { spot: "s.behind-the-scenes.00000000", heading: "A place that's gone" }),
  S("ps5", { page: "about", heading: "On another page's place" }),
]);
build({ SITE_TEXT_FILE: wording, PAGE_PHOTOS_FILE: photos, ARTICLES_FILE: posts, PAGE_SECTIONS_FILE: sections, SUPPORTERS_FILE: FIX("none.json"), SITE_PREVIEW: "0", SITE_URL: "https://example.org/" });
const h2 = read("index.html");
ok(!/noindex/.test(h2) && !/class="preview"/.test(h2), "a launched build has no PREVIEW banner and lets search engines in");
const robots = read("robots.txt");
ok(/Allow: \//.test(robots) && /Disallow: \/edit\//.test(robots) && /Sitemap: https:\/\/example\.org\/sitemap\.xml/.test(robots), "launched robots.txt: everything but the edit page, and where the sitemap is");
ok(h2.includes("First paragraph &lt;img src=x") && !h2.includes("First paragraph <img"), "saved wording is built into the page, escaped");
ok(h2.includes("First paragraph &lt;img src=x onerror=&quot;window.__pwned=1&quot;&gt;&lt;script&gt;window.__pwned=1&lt;/script&gt;<br>next line"), "in a one-paragraph spot, a new line stays a line break");
ok(/<p>One paragraph<\/p><h2 class="h2">A new heading<\/h2><p>Another paragraph<\/p>/.test(read("about/index.html")), "in a block, blank lines make paragraphs and ## makes a heading");
ok(/<title>A brand new title<\/title>/.test(h2), "a saved page title is used");
const cfg = h2.match(/<script>window\.SITE=(.*?);<\/script>/)[1];
ok(cfg.includes("the rescue \\u003cimg") && !cfg.includes("<"), "saved script phrases are built in, with no raw < in the settings");
const sup = read("supporters/index.html");
ok(/<figure[^>]*data-pp="pp1"/.test(sup) && sup.includes('alt="A dog &lt;img') && sup.includes("A caption &lt;img") && !sup.includes("A caption <img"), "a photo added to a page is built in, its words escaped");
const bts2 = read("behind-the-scenes/index.html"), order = [...bts2.matchAll(/data-(?:sec|ps)="([^"]+)"/g)].map(m => m[1]);
ok(order.join() === [secKeys[0], "ps3", secKeys[1], "ps1", "ps2", secKeys[2]].join(), "sections are built in below the part they were added under, in order: " + order.join(", "));
ok(!/A place that's gone|On another page/.test(bts2) && !/On another page/.test(read("about/index.html")), "a section whose place is gone, or that's for another page's place, isn't built in");
const ps1 = bts2.match(/<section class="addsec" data-ps="ps1"[\s\S]*?<\/section>/)[0];
ok(ps1.includes("Getting the yard ready &lt;img") && ps1.includes("In the works &lt;img") && ps1.includes("<p>First &lt;img") && ps1.includes("<h3>Next up</h3><p>Fencing</p>") && !/<img src=x/.test(ps1),
  "a section's label, heading and words are built in, escaped, with ## as a smaller heading");
ok(/<div class="split photo-left"><figure class="photo"><img src="\/assets\/photos\/dog-tyce\.jpg" alt="A dog &lt;img/.test(ps1), "its photo, on the side picked, with its description escaped");
ok(/<a class="btn royal" href="https:\/\/example\.org\/sniffari\/">Day outs<\/a>/.test(ps1) && /<a class="btn ghost" href="https:\/\/elsewhere\.example\.com\/" target="_blank" rel="noopener">Elsewhere/.test(ps1) && !/javascript:|>Bad</.test(ps1),
  "its buttons: this site's own links in the same tab, others in a new one, and no javascript: link");
ok(/data-edit="sections:ps1"/.test(ps1) && /"ps":"ps1@[^"]+ ps2@[^"]+ ps3@/.test(bts2), "it has an Edit pencil, and the page notes which sections it was built with");
ok(exists("twin-squawk/rocket-goes-to-the-beach/index.html") && exists("twin-squawk/no-photo-post/index.html"), "each Twin Squawk post gets a page of its own");
ok(!fs.readdirSync(path.join(OUT, "twin-squawk")).some(f => /escape/.test(f)) && !exists("escape/index.html"), "a post with a bad address is skipped");
const post = read("twin-squawk/rocket-goes-to-the-beach/index.html");
ok(/<meta property="og:title" content="Rocket goes to the beach &lt;img/.test(post) && /og:url" content="https:\/\/example\.org\/twin-squawk\/rocket-goes-to-the-beach\/"/.test(post), "a post's page has its own link preview title and address, escaped");
ok(/og:image" content="https:\/\/example\.org\/[^"]+"/.test(post) && /A first look at the ocean\./.test(post), "with its photo and summary in the preview");
ok(/"post":"rocket-goes-to-the-beach"/.test(post), "and opens that post when it loads");
const map = read("sitemap.xml");
ok(map.includes("https://example.org/twin-squawk/rocket-goes-to-the-beach/") && map.includes("https://example.org/twin-squawk/no-photo-post/"), "the posts are in the sitemap");
ok(/^[0-9a-f]+/.test(read("twin-squawk/stamp.txt")), "the build notes which posts it built, so a new one triggers a rebuild");
const h1s = post.match(/<h1[\s>][\s\S]*?<\/h1>/g) || [];
ok(h1s.length === 1 && /^<h1 id="sqname">Rocket goes to the beach &lt;img/.test(h1s[0]) && /<p class="ph1"[^>]*>/.test(post), "a post's page has one main heading, the post's title; the page's own big title looks the same but isn't one");
ok(/<h1[\s>]/.test(read("twin-squawk/index.html")) && !/<h1 id="sqname">/.test(read("twin-squawk/index.html")), "the Twin Squawk page itself keeps its own main heading");
// nobody on the Supporters page yet: no links to an empty page, and the stamp says so, so the first name brings them back
ok(!/data-supporters-link|href="\/supporters\/"/.test(h2) && !/href="\/supporters\/"/.test(bts2) && exists("supporters/index.html"), "with nobody on the Supporters page, nothing links to it (the page is still there)");
ok(/ no-supporters$/.test(read("twin-squawk/stamp.txt").trim()), "and the stamp notes it, so adding the first supporter rebuilds the site");
const photoPage = read("send-a-photo/index.html");
ok(/<meta name="robots" content="noindex/.test(photoPage) && !map.includes("/send-a-photo/"), "Send a Photo is still built, but kept out of search engines and the sitemap");

// ---------- small copies of photos, for tiles and cards (site/assets/pagephotos.js) ----------
const PP = createRequire(import.meta.url)("../site/assets/pagephotos.js");
const ST = "https://x.supabase.co/storage/v1/object/public/photos/pages/stories/";
const srcs = html => [...html.matchAll(/<img src="([^"]+)"(?: data-full="([^"]+)")?/g)].map(m => [m[1].replace(ST, ""), (m[2] || "").replace(ST, "")]);
const mont = srcs(PP.figure({ id: "m1", layout: "montage", photos: [{ url: ST + "a.jpg" }, { url: ST + "b.jpg" }, { url: ST + "c.jpg", z: 3 }, { url: "assets/photos/dog-tyce.jpg" }] }, "/"));
ok(JSON.stringify(mont) === JSON.stringify([["a.jpg", ""], ["b.sm.jpg", "b.jpg"], ["c.jpg", ""], ["/assets/photos/dog-tyce.jpg", ""]]),
  "a montage's tiles use small copies (keeping the full photo to open), but not its big first tile, a photo zoomed in a lot, or one that came with the site: " + JSON.stringify(mont));
const rowTiles = PP.figure({ id: "r1", layout: "row", photos: [{ url: ST + "a.jpg" }] }, "/");
ok(srcs(rowTiles)[0][0] === "a.sm.jpg" && rowTiles.includes("onerror=\"if(this.dataset.full){this.src=this.dataset.full;this.removeAttribute(&#39;data-full&#39;)}\""), "a row's tiles do too, and switch to the full photo if the small copy isn't there");
ok(srcs(PP.figure({ id: "f1", layout: "full", photos: [{ url: ST + "a.jpg" }] }, "/"))[0][0] === "a.jpg" && PP.small(ST + "a.png") === "" && PP.small(ST + "a.sm.jpg") === "" && PP.smallName("animals/x-y.jpg") === "animals/x-y.sm.jpg",
  "a big photo uses the full one; there are no small copies of PNGs or of small copies");

// ---------- back to the build the other tests use ----------
build(plain);
ok(!exists("twin-squawk/rocket-goes-to-the-beach/index.html") && /PREVIEW/.test(read("index.html")) && !/data-ps=/.test(read("behind-the-scenes/index.html")), "rebuilt plain for the other tests");
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(report("build"));
