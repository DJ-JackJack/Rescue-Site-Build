// Opens the public pages in Chromium against the fake Supabase in fake-supabase.mjs and checks what each live part
// shows: who's visible (and who must not be), the numbers, links (only real http(s) ones), the forms, the fan art
// form, wording saved on the edit page, visitor counts, and that nothing from the database ever runs as code.
// Build the site first, as described in edit.test.mjs, then:
//   node tests/site.test.mjs
// Prints PASS or FAIL for each check, and exits 1 if any failed.
import fs from "node:fs";
import { fakeSupabase, setup, newPage, ok, report, wait, overflow, pwned, errors, fixture, SB, ago, XSS } from "./fake-supabase.mjs";

const { B, browser, close } = await setup(8795);
const text = (p, sel) => p.locator(sel).first().innerText();
const flat = s => s.replace(/\s+/g, " ").trim();
const noBadLinks = p => p.evaluate(() => ![...document.querySelectorAll("a[href], img[src]")].some(e => /^\s*javascript:/i.test(e.getAttribute("href") || e.getAttribute("src") || "")));
async function open(path, opts) {
  const { ctx, p, sb } = await newPage(browser, opts);
  await p.goto(B + path); await wait(p, 900);
  return { ctx, p, sb };
}
async function clean(p, what) {
  ok(!(await pwned(p)) && await noBadLinks(p), `${what}: nothing from the data runs as code, and no javascript: links`);
  ok(!p.errs.length && !(await overflow(p)), `${what}: no errors, and it fits a phone` + errors(p));
}

// ---------- home ----------
{
  const { ctx, p } = await open("");
  const goal = flat(await text(p, "[data-goals]"));
  ok(/Hay for the herds<img/.test(goal) && /Willow Woods Equine Sanctuary/.test(goal), "home: the featured goal, its name as plain text");
  ok(/Round bales 35 of 70/.test(goal) && /Square bales 50 of 200/.test(goal) && /Updated 2 days ago/.test(goal), "home: the goal's lines and how fresh the numbers are");
  ok((await p.locator('[data-goals] a[href="https://example.org/give"]').count()) === 1 && /never handles money/.test(goal), "home: Give goes to the sanctuary's own page, and says the site never handles money");
  const names = await p.$$eval("[data-wall] .pet b", bs => bs.map(b => b.textContent));
  ok(names.length > 0 && names.length <= 8, "home: the newest animals, 8 at most (" + names.length + ")");
  ok(!names.some(n => /Hidden Hank|No Consent|Quiet Pup|Ghost|Old Blue/.test(n)), "home: no hidden animals, none without an OK, none from a rescue that hasn't said yes, no dog unchecked for 4 weeks, nobody in memory");
  const stat = flat(await text(p, "[data-statblock]"));
  ok(/5 of 6/.test(stat), "home: the 'home within 3 months' number once 5 dogs count: " + stat.slice(0, 80));
  await clean(p, "home");
  await ctx.close();
}

// ---------- Happy Tails, and an animal's journey ----------
{
  const { ctx, p } = await open("animals/");
  const names = await p.$$eval("[data-wall] .pet b", bs => bs.map(b => b.textContent));
  ok(names.length === 8 && names.includes("Shadow" + '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>'), "Happy Tales: the 8 animals visitors may see, names as plain text");
  ok(!names.some(n => /Ebay|Clover|Duke/.test(n)), "Happy Tails leaves out the Story Spotlight horses");
  const counts = flat(await text(p, "[data-counts]"));
  ok(/4 adopted/.test(counts) && /1 in foster/.test(counts) && /1 still looking/.test(counts) && /1 in memory/.test(counts) && /1 placed or released/.test(counts), "the counts: " + counts);
  ok((await p.locator(".pet img").count()) >= 1 && !(await p.locator('.pet img[src^="javascript"]').count()), "photos show, and a javascript: photo is dropped");
  const filters = await p.$$eval("button[data-f]", bs => bs.filter(b => !b.hidden).map(b => b.dataset.f));
  ok(filters.includes("all") && filters.includes("adopted") && !filters.includes("sanctuary"), "filter buttons only for outcomes there are: " + filters.join(","));
  await p.click('button[data-f="adopted"]'); await wait(p, 200);
  ok((await p.locator("[data-wall] .pet").count()) === 4, "the Adopted filter shows the 4 adopted");
  await p.click('button[data-f="all"]'); await wait(p, 200);
  await p.click('.pet:has-text("Rocket")'); await wait(p, 400);
  ok(await p.locator("#journey[open]").isVisible() && (await text(p, "#jname")) === "Rocket", "tapping an animal opens their story");
  ok((await p.locator("#jstory p").count()) === 2 && /trust\.<img/.test(await text(p, "#jstory")), "their story, in paragraphs, as plain text");
  const notes = await p.$$eval("#jnotes li p", ps => ps.map(x => x.textContent));
  ok(notes.length === 2 && /beach/.test(notes[0]), "updates, newest first");
  await p.click(".jclose"); await wait(p, 200);
  ok(!(await p.locator("#journey[open]").count()), "and it closes");
  await p.click('.pet:has-text("Juniper")'); await wait(p, 400);
  ok(/Featured/.test(await text(p, "#jsteps")) && /Home 10 days after the video/.test(await text(p, "#jsteps")), "with no journey written, the steps come from the dates");
  await p.click(".jclose"); await wait(p, 200);
  await p.click('.pet:has-text("Old Blue")'); await wait(p, 400);
  const steps = flat(await text(p, "#jsteps"));
  ok(/Adopted/.test(steps) && /In memory/.test(steps) && /Forever loved/.test(steps), "someone who has passed away: their journey ends quietly, in memory: " + steps);
  await clean(p, "Happy Tails");
  await ctx.close();
}

// ---------- an animal's own link, and Share ----------
{
  // a phone with no share menu: Share copies the link
  const { ctx, p } = await open("animals/", { init: () => {
    window.__copied = [];
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: s => { window.__copied.push(s); return Promise.resolve(); } }, configurable: true });
  } });
  const fit = await p.$$eval(".pet", cs => cs.every(c => { const ch = c.querySelector(".chip"); return !ch || ch.getBoundingClientRect().right <= c.getBoundingClientRect().right + 0.5; }));
  ok(fit, "on a phone, every card's label (like Still looking) stays inside its card");
  await p.click('.pet:has-text("Rocket")'); await wait(p, 400);
  ok(new URL(p.url()).hash === "#rocket-a5", "opening an animal's story gives the address their own link: " + p.url());
  ok(/Share their story/.test(await text(p, "#jshare")), "their story has a Share button");
  await p.click("#jshare"); await wait(p, 200);
  const copied = await p.evaluate(() => window.__copied);
  ok(copied.length === 1 && copied[0] === B + "animals/#rocket-a5" && /Link copied/.test(await text(p, "#jshare")), "Share copies their link: " + copied.join(" "));
  await p.click(".jclose"); await wait(p, 200);
  ok(new URL(p.url()).hash === "", "closing their story takes their link off the address");
  await p.click('.pet:has-text("Juniper")'); await wait(p, 400);
  ok(/Share their story/.test(await text(p, "#jshare")) && new URL(p.url()).hash === "#juniper-a4", "the next animal's Share button starts fresh, with their own link");
  await p.click(".jclose"); await wait(p, 200);
  await p.evaluate(() => { location.hash = "#main"; }); await wait(p, 300);
  ok(!(await p.locator("#journey[open]").count()), "other links on the page don't open a story");
  await ctx.close();
}
{
  // arriving on the link opens their story, and a phone's share menu is used when there is one
  const { ctx, p } = await open("animals/#rocket-a5", { init: () => { window.__shared = []; navigator.share = d => { window.__shared.push(d); return Promise.resolve(); }; } });
  ok(await p.locator("#journey[open]").isVisible() && (await text(p, "#jname")) === "Rocket", "arriving on an animal's link opens their story");
  await p.click("#jshare"); await wait(p, 200);
  const shared = await p.evaluate(() => window.__shared);
  ok(shared.length === 1 && shared[0].title === "Rocket" && shared[0].url === B + "animals/#rocket-a5", "with a share menu, Share uses it: " + JSON.stringify(shared));
  await p.click(".jclose"); await wait(p, 200);
  await p.evaluate(() => { location.hash = "#a-new-name-a4"; }); await wait(p, 400);
  ok(await p.locator("#journey[open]").isVisible() && (await text(p, "#jname")) === "Juniper", "a link still finds them by the end, the start of their id, if their name is changed");
  await p.click(".jclose"); await wait(p, 200);
  await p.evaluate(() => { location.hash = "#hidden-hank-a8"; }); await wait(p, 400);
  ok(!(await p.locator("#journey[open]").count()), "a link to an animal visitors can't see opens nothing");
  await clean(p, "an animal's own link");
  await ctx.close();
}
{
  // card photos: the small copy where there is one, else the full photo; the story opens with the same small copy
  const sb = fakeSupabase(), pic = fs.readFileSync(fixture("small.jpg")), ST = SB + "/storage/v1/object/public/photos/";
  sb.files["animals/juniper.jpg"] = pic; sb.files["animals/juniper.sm.jpg"] = pic; sb.files["animals/rocket.jpg"] = pic;
  sb.D.animals.find(a => a.id === "a4").photo_url = ST + "animals/juniper.jpg";
  sb.D.animals.find(a => a.id === "a5").photo_url = ST + "animals/rocket.jpg";
  const { ctx, p } = await open("animals/", { sb });
  const shown = async name => { const img = p.locator(`.pet:has-text("${name}") img`); await img.scrollIntoViewIfNeeded(); await wait(p, 500);
    return img.evaluate(i => ({ src: i.currentSrc.replace(/^.*\/photos\//, ""), ok: i.complete && i.naturalWidth > 0 })); };
  const j = await shown("Juniper"), r = await shown("Rocket");
  ok(j.src === "animals/juniper.sm.jpg" && j.ok, "a card shows the photo's small copy: " + JSON.stringify(j));
  ok(r.src === "animals/rocket.jpg" && r.ok, "with no small copy yet, the card shows the full photo instead: " + JSON.stringify(r));
  await p.click('.pet:has-text("Juniper")'); await wait(p, 400);
  ok(/juniper\.sm\.jpg$/.test(await p.locator("#jpic img").getAttribute("src")), "their story's picture uses the small copy too");
  await p.click(".jclose"); await wait(p, 200);
  await clean(p, "small copies");
  await ctx.close();
}
{
  // shared from the home page, the link still goes to Happy Tails
  const { ctx, p } = await open("", { init: () => { window.__shared = []; navigator.share = d => { window.__shared.push(d); return Promise.resolve(); }; } });
  await p.click('[data-wall] .pet:has-text("Rocket")'); await wait(p, 400);
  await p.click("#jshare"); await wait(p, 200);
  const shared = await p.evaluate(() => window.__shared);
  ok(shared.length === 1 && shared[0].url === B + "animals/#rocket-a5", "Share on the home page links to their story on Happy Tails: " + JSON.stringify(shared));
  await ctx.close();
}

// ---------- shelter goals ----------
{
  const { ctx, p } = await open("shelter-goals/");
  const active = flat(await text(p, '[data-goals="active"]')), met = flat(await text(p, '[data-goals="met"]'));
  ok(/Hay for the herds/.test(active) && /Crates for transport/.test(active) && !/Secret goal/.test(active), "active goals, but not one from a rescue that hasn't said yes");
  ok(/An update is coming from Harbor City Animal Shelter/.test(active), "numbers older than 2 weeks aren't shown as current");
  ok(/Donation link coming soon/.test(active), "a goal without a donation link says one is coming");
  ok(/Winter blankets/.test(met) && /Met /.test(met), "met goals, with when");
  await clean(p, "shelter goals");
  await ctx.close();
}

// ---------- rescues ----------
{
  const { ctx, p } = await open("rescues/");
  const cards = await p.$$eval(".rescue h3", hs => hs.map(h => h.textContent));
  ok(cards.length === 2 && !cards.includes("Quiet Rescue"), "a card per rescue that's said yes: " + cards.join(", "));
  const harbor = p.locator(".rescue", { hasText: "Harbor City" });
  ok(/home\.<img/.test(await harbor.innerText()), "a rescue's mission shows as plain text");
  ok((await harbor.locator('a[href="https://example.org/wish"]').count()) === 1 && !(await harbor.innerText()).includes("Bad link"), "their extra links show, and a javascript: one is left out");
  ok(/Rocket/.test(await harbor.locator(".minis").innerText()) && (await harbor.locator('a[href="https://example.org/rocket"]').count()) === 1, "their dogs, with the live listing for one still looking");
  ok(/Adoption Day/.test(await harbor.innerText()) && !(await harbor.locator(".events a").count()), "their upcoming events, with no javascript: link");
  ok((await p.locator('.rescue a[href="/willow-woods/"]').count()) === 1, "Willow Woods links to its own page");
  await clean(p, "rescues");
  await ctx.close();
}

// ---------- Willow Woods ----------
{
  const { ctx, p } = await open("willow-woods/");
  const herds = await p.$$eval("[data-horses] .herd", hs => hs.map(h => h.querySelector("h3").textContent + ": " + [...h.querySelectorAll(".pet b")].map(b => b.textContent).join(",")));
  ok(herds.join(" | ") === "Herd One: Ebay,Clover | More horses: Duke", "the horses by herd, in order: " + herds.join(" | "));
  ok(/Sound Bath<img/.test(await text(p, "[data-events]")) && (await p.locator('[data-events] a[href="https://example.org/sound"]').count()) === 1, "its events, as plain text, with their link");
  ok(/Hay for the herds/.test(await text(p, "[data-goals]")), "its goal");
  const collabs = flat(await text(p, "[data-collabs]"));
  ok(/Happening now.*Barn makeover.*Since/.test(collabs) && /Coming up.*Spring open house/.test(collabs), "working together: what's happening now and coming up");
  ok((await p.locator('[data-partner-links] a[href="https://example.org/hay"]').count()) === 1, "its extra links");
  await clean(p, "Willow Woods");
  await ctx.close();
}

// ---------- stories: the spotlight ----------
{
  const { ctx, p } = await open("stories/");
  ok(/At Willow Woods Equine Sanctuary/.test(await text(p, "[data-spotlight]")) && /Ebay/.test(await text(p, "[data-spotlight]")), "the Story Spotlight groups animals by where they live");
  await clean(p, "stories");
  await ctx.close();
}

// ---------- Sniffari ----------
{
  const { ctx, p } = await open("sniffari/");
  ok((await p.locator("[data-sniffari] .sn").count()) === 2 && /Bay Humane<img/.test(await text(p, "[data-sniffari]")), "the day-out programs, names as plain text");
  ok((await p.locator('[data-sniffari] a[href="https://example.org/paws"]').count()) === 1 && (await p.locator("[data-sniffari] .sn").nth(1).locator("a.btn").count()) === 0, "a sign-up button only for a real link");
  ok(/Bay Humane/.test(await text(p, "[data-sleepovers]")), "programs with sleepovers get their own list");
  ok(/Rocket's day out/.test(await text(p, "[data-videos]")) && /TikTok/.test(await text(p, "[data-videos]")), "day-out videos, with where they were posted");
  ok(/Shore Cafe/.test(await text(p, "[data-places]")), "dog-friendly places");
  ok(/Beach day/.test(await text(p, "[data-adventures]")), "day outs");
  await clean(p, "Sniffari");
  await ctx.close();
}

// ---------- foster ----------
{
  const { ctx, p } = await open("foster/");
  ok((await p.locator("[data-fosters] .sn").count()) === 2, "the foster programs");
  ok(/1 of the 2 programs listed here are free to foster/.test(await text(p, "[data-foster-free]")), "how many are free");
  await clean(p, "foster");
  await ctx.close();
}

// ---------- help: by city, then by kind of help ----------
{
  const { ctx, p } = await open("help/");
  const cities = await p.$$eval("[data-cities] .city", cs => cs.map(c => c.id));
  ok(cities.join(",") === "virginia-beach,chesapeake", "a section for each city with a listing: " + cities.join(","));
  const city = flat(await p.locator("#chesapeake").innerText());
  ok(/Pet Pantry/.test(city) && /Free food<img/.test(city) && /Low Cost Vet/.test(city) && !/Hidden Clinic/.test(city), "a city's listings, as plain text, without hidden ones");
  ok((await p.locator('#chesapeake a[href="tel:5555550100"]').count()) === 1 && (await p.locator('#chesapeake a[href="mailto:vet@example.org"]').count()) === 1, "phone numbers and emails can be tapped");
  ok(/Call first/.test(city), "a listing's caution shows");
  ok(await p.locator("[data-city-nav]").isVisible() && (await p.locator("[data-city-nav] .placebtns a").count()) === 2, "buttons to jump to each city");
  await clean(p, "help");
  // a quick way out, in the corner the whole way down
  const qx = p.locator("a.qexit");
  const cornered = () => qx.evaluate(el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return s.position === "fixed" && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && innerWidth - r.right < 40 && innerHeight - r.bottom < 40; });
  ok(await qx.isVisible() && (await qx.innerText()) === "Leave this page quickly" && await cornered(), "help: a 'Leave this page quickly' button in the bottom corner");
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await wait(p, 300);
  ok(await cornered(), "help: it stays in the corner at the bottom of the page");
  ok(await p.evaluate(() => { const q = document.querySelector(".qexit").getBoundingClientRect(), f = document.querySelector("footer .fine").getBoundingClientRect(); return f.bottom <= q.top; }), "help: the footer has room below it, so the button never covers the last line");
  await ctx.route("https://www.google.com/**", r => r.fulfill({ contentType: "text/html", body: "<title>Search</title>" }));
  const steps = await p.evaluate(() => history.length);
  await qx.click(); await p.waitForURL(/google\.com/, { timeout: 5000 }).catch(() => {});
  ok(/^https:\/\/www\.google\.com\//.test(p.url()) && (await p.evaluate(() => history.length)) === steps, "help: tapping it swaps the page for Google, and adds nothing to Back: " + p.url());
  await ctx.close();
}
{
  const { ctx, p } = await open("help/", { phone: false });
  ok(await p.locator("a.qexit").evaluate(el => { const r = el.getBoundingClientRect(); return getComputedStyle(el).position === "fixed" && innerWidth - r.right < 40 && innerHeight - r.bottom < 40; }), "help on a computer: the quick exit sits in the bottom corner too");
  await ctx.close();
}
{
  const { ctx, p } = await open("care-for-yourself/");
  ok((await p.locator("a.qexit").count()) === 0 && (await p.locator("[data-quick-exit]").count()) === 1, "Caring for Yourself keeps its own quick exit, in its abuse-at-home section");
  await ctx.close();
}

// ---------- a bonded pair on one card counts as two ----------
{
  const pair = () => { const sb = fakeSupabase(); sb.D.animals.push({ ...sb.D.animals.find(a => a.id === "a2"), id: "a16", name: "Salt & Pepper", how_many: 2, featured_on: ago(130), adopted_on: ago(125) }); return sb; };
  let { ctx, p } = await open("animals/", { sb: pair() });
  ok(/6 adopted/.test(flat(await text(p, "[data-counts]"))), "Happy Tales: a pair on one card (how many: 2) counts as 2 adopted: " + flat(await text(p, "[data-counts]")));
  await p.click('button[data-f="adopted"]'); await wait(p, 200);
  ok((await p.locator("[data-wall] .pet").count()) === 5 && (await text(p, "#wall-count")) === "Showing 6 animals", "the Adopted filter shows 5 cards, and says 6 animals: " + await text(p, "#wall-count"));
  await ctx.close();
  ({ ctx, p } = await open("", { sb: pair() }));
  ok(/7 of 8/.test(flat(await text(p, "[data-statblock]"))), "home: both dogs in the pair count in the 'home within 3 months' number: " + flat(await text(p, "[data-statblock]")).slice(0, 80));
  await ctx.close();
  ({ ctx, p } = await open("partner/", { sb: pair() }));
  ok((await text(p, '[data-stat="dogs"]')) === "8", "Partner page: dogs featured so far counts both: " + await text(p, '[data-stat="dogs"]'));
  await ctx.close();
}

// ---------- Twin Squawk ----------
{
  const { ctx, p } = await open("twin-squawk/");
  const titles = await p.$$eval("[data-articles] .sqcard b", bs => bs.map(b => b.textContent));
  ok(titles.join("|") === "Rocket goes to the beach", "only posts that are live: not a scheduled one, not a draft");
  await p.click(".sqcard"); await wait(p, 500);
  ok(await p.locator("#article[open]").isVisible() && (await text(p, "#sqname")) === "Rocket goes to the beach" && (await text(p, "#article .sqhead")) === "The waves", "a post opens in the reader, with its headings");
  ok(/right in\. <img/.test(await p.locator("#article").innerText()), "its words are plain text");
  await clean(p, "Twin Squawk");
  await ctx.close();
}
{
  const { ctx, p } = await open("twin-squawk/#rocket-goes-to-the-beach");
  ok(await p.locator("#article[open]").isVisible(), "a link to a post opens it");
  await ctx.close();
}
{
  const { ctx, p } = await open("twin-squawk/brand-new-post/");
  ok(p.url().endsWith("/twin-squawk/#brand-new-post"), "a post's own page that isn't built yet opens it on the Twin Squawk page instead: " + p.url());
  await ctx.close();
}

// ---------- supporters and fan art ----------
{
  const { ctx, p } = await open("supporters/");
  const names = await p.$$eval("[data-supporters] li b", bs => bs.map(b => b.textContent));
  ok(names.join("|") === "Alex|Sam" + '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>', "supporters' names A to Z, as plain text, without hidden ones");
  ok(/Alliance Hero/i.test(await text(p, "[data-supporters]")), "with their tier");
  await clean(p, "supporters");
  await ctx.close();
}
{
  const { ctx, p, sb } = await open("fan-art/");
  ok((await p.locator("[data-fanart] li.fa").count()) === 2, "the fan art gallery");
  ok((await p.locator('[data-fanart] a[href="https://example.org/mia"][rel~="nofollow"][rel~="ugc"]').count()) === 1, "an artist's credit links to their page");
  ok(/by Anon/.test(await text(p, "[data-fanart]")) && (await p.locator("[data-fanart] li.fa").nth(1).locator("a").count()) === 0, "a javascript: credit link isn't a link");
  // the form
  const form = p.locator("[data-fanart-form]");
  await form.locator('[name="credit"]').fill("Jo"); await form.locator('[name="email"]').fill("jo@example.com");
  for (const n of ["made", "ok", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[type="submit"]').click(); await wait(p, 400);
  ok(await form.locator('[name="image"]').evaluate(i => !i.validity.valid) && !sb.log.some(l => l.fanart), "sending without art is stopped: the art is required");
  await form.locator('[name="image"]').setInputFiles(fixture("photo-with-location.jpg")); await wait(p, 1200);
  ok(await form.locator(".fa-preview").isVisible(), "a preview of the art shows");
  await form.locator('[type="submit"]').click(); await wait(p, 1200);
  const sent = sb.log.find(l => l.fanart);
  ok(sent && sent.fanart.credit === "Jo" && sent.fanart.email === "jo@example.com" && sent.fanart.made === "yes", "the art goes to the inbox with the credit, email and the boxes ticked");
  ok(sent && sent.image.jpeg && !sent.image.exif && !sent.image.gps, "the picture is redrawn first: no camera or location data");
  ok(/Thank you! Your art reached/.test(await form.locator(".formmsg").innerText()), "and says thank you");
  await clean(p, "fan art");
  await ctx.close();
}
{
  const { ctx, p, sb } = await open("fan-art/", { sb: fakeSupabase({ fanartReply: { status: 429, body: { error: "slow" } } }) });
  const form = p.locator("[data-fanart-form]");
  await form.locator('[name="credit"]').fill("Jo"); await form.locator('[name="email"]').fill("jo@example.com");
  for (const n of ["made", "ok", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[name="image"]').setInputFiles(fixture("small.jpg")); await wait(p, 600);
  await form.locator('[type="submit"]').click(); await wait(p, 800);
  ok(/a lot of art from this email today/.test(await form.locator(".formmsg").innerText()), "too much art from one email is told to try tomorrow");
  await ctx.close();
}

// ---------- Send a Photo: photos for the Matching game ----------
{
  const { ctx, p, sb } = await open("send-a-photo/");
  const items = await p.$$eval("[data-gamephoto-wishlist] li b", bs => bs.map(b => b.textContent));
  ok(items.length === 2 && items[0].startsWith("The Whale Eye<img") && items[1] === "The Skin Ripple", "Send a Photo lists the pairs asked for that have no photo, hidden ones too, as plain text: " + items.join(" | "));
  ok(!items.some(t => /Head Tilt|Play Bow/.test(t)), "but not pairs nobody asked for, or that already have a photo");
  ok(!(await p.locator("[data-gamephoto-wishlist-empty]").isVisible()), "the 'nothing needed' line hides");
  const thanks = await p.$$eval("[data-gamephoto-thanks] li b", bs => bs.map(b => b.textContent));
  ok(thanks.length === 1 && thanks[0].startsWith("Jamie<img") && await p.locator("[data-gamephoto-thanks]").isVisible(), "the thank-you list credits photos in the game, as plain text, and not ones on hidden pairs: " + thanks.join(" | "));
  const opts = await p.$$eval("select[data-gamephoto-pairs] option", os => os.map(o => o.value));
  ok(opts.join(",") === "mp1,mp2,other", "the form offers the same list, plus Something else: " + opts.join(","));
  await p.click('[data-pick="mp2"]'); await wait(p, 300);
  ok((await p.inputValue("select[data-gamephoto-pairs]")) === "mp2", "I have one of these picks it in the form");
  const form = p.locator("form[data-gamephoto-form]");
  await form.locator('[name="email"]').fill("pet@example.com");
  for (const n of ["mine", "ok", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[type="submit"]').click(); await wait(p, 300);
  ok(await form.locator('[name="image"]').evaluate(i => !i.validity.valid) && !sb.log.some(l => l.gamephoto), "sending without a photo is stopped: the photo is required");
  await form.locator('[name="image"]').setInputFiles(fixture("photo-with-location.jpg")); await wait(p, 1200);
  ok(await form.locator(".fa-preview").isVisible(), "a preview of the photo shows");
  await form.locator('[name="note"]').fill("Her back twitched when I petted her"); await form.locator('[name="credit"]').fill("Sam");
  await form.locator('[type="submit"]').click(); await wait(p, 1200);
  const sent = sb.log.find(l => l.gamephoto);
  ok(sent && sent.gamephoto.pair === "mp2" && sent.gamephoto.email === "pet@example.com" && ["mine", "ok", "age"].every(k => sent.gamephoto[k] === "yes") && sent.gamephoto.note.startsWith("Her back"), "the photo goes to the private inbox with what it shows, the note and the boxes ticked");
  ok(sent && sent.image.jpeg && !sent.image.exif && !sent.image.gps, "the photo is redrawn first: no camera or location data");
  ok(/Thank you! Your photo reached/.test(await form.locator(".formmsg").innerText()) && sb.D.game_photo_submissions.length === 2, "and says thank you");
  ok(!sb.writes().length, "sending a photo changes nothing on the site");
  await clean(p, "Send a Photo");
  await ctx.close();
}
{
  const sb = fakeSupabase(); sb.D.match_pairs.forEach(x => { x.wanted = false; });
  const { ctx, p } = await open("send-a-photo/", { sb });
  ok(await p.locator("[data-gamephoto-wishlist-empty]").isVisible() && !(await p.locator("[data-gamephoto-wishlist]").isVisible()), "with nothing asked for, the page says so");
  ok((await p.$$eval("select[data-gamephoto-pairs] option", os => os.map(o => o.value))).join() === "other", "and the form still takes something else");
  sb.D.match_pairs.forEach(x => { x.photo_credit = null; });
  await p.reload(); await wait(p, 900);
  ok(!(await p.locator("[data-gamephoto-thanks]").isVisible()), "with no credits yet, there's no thank-you list");
  await ctx.close();
}
{
  const { ctx, p } = await open("send-a-photo/", { sb: fakeSupabase({ gamePhotoReply: { status: 429, body: { error: "slow" } } }) });
  const form = p.locator("form[data-gamephoto-form]");
  await form.locator('[name="email"]').fill("pet@example.com");
  for (const n of ["mine", "ok", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[name="image"]').setInputFiles(fixture("small.jpg")); await wait(p, 600);
  await form.locator('[type="submit"]').click(); await wait(p, 800);
  ok(/a lot of photos from this email today/.test(await form.locator(".formmsg").innerText()) && await form.locator('[type="submit"]').isEnabled(), "too many photos from one email is told to try tomorrow");
  await ctx.close();
}
{
  // while the list loads, the page says so; never "I have photos for everything" before it knows
  const { ctx, p } = await newPage(browser);
  await p.route("**/rest/v1/rpc/game_photo_wishlist", async r => { await new Promise(ok => setTimeout(ok, 1500)); await r.fallback(); });
  await p.goto(B + "send-a-photo/"); await wait(p, 500);
  ok(await p.locator("[data-gamephoto-wishlist-loading]").isVisible() && !(await p.locator("[data-gamephoto-wishlist-empty]").isVisible()), "while the list loads, Send a Photo says so, not that it has everything");
  await wait(p, 1800);
  ok(!(await p.locator("[data-gamephoto-wishlist-loading]").isVisible()) && await p.locator("[data-gamephoto-wishlist]").isVisible(), "then the list shows");
  await ctx.close();
}
{
  const { ctx, p } = await newPage(browser);
  await p.route("**/rest/v1/rpc/game_photo_wishlist", r => r.abort());
  await p.goto(B + "send-a-photo/"); await wait(p, 900);
  ok(await p.locator("[data-gamephoto-wishlist-failed]").isVisible() && !(await p.locator("[data-gamephoto-wishlist-empty]").isVisible()) && !(await p.locator("[data-gamephoto-wishlist-loading]").isVisible()),
    "if the list can't load, the page says to refresh, and never that it has photos for everything");
  ok((await p.$$eval("select[data-gamephoto-pairs] option", os => os.map(o => o.value))).join() === "other", "and the form still takes a photo");
  await ctx.close();
}
{
  const { ctx, p } = await open("animal-guardian-alliance/");
  ok((await p.locator('a[href="/send-a-photo/"]').count()) === 0, "the Alliance page no longer links to Send a Photo (the page itself stays up)");
  const top = p.locator('.phead [data-checked-by="aga"]');
  ok(await top.isVisible() && (await top.innerText()).includes("Checked by Paws Vet Care (the first-aid scenarios<img") && !(await top.innerText()).includes("Hidden Helper") && (await top.locator("a").count()) === 0,
    "the top of the Alliance page says who checked it, and what, as plain text: a bad link isn't linked, and a hidden credit doesn't show: " + (await top.innerText()));
  await wait(p, 600);
  const cards = await p.$$eval(".gcardl h3", hs => hs.map(x => x.innerText));
  ok(!cards.includes("Matching") && cards.includes("What Would You Do?"), "Matching is on the shelf (fewer than 2 pairs on), and What Would You Do? is in its spot: " + cards.join(" | "));
  const sc = p.locator(".gcardl", { hasText: "What Would You Do?" });
  ok(/Coming soon/.test(await sc.innerText()) && (await sc.locator(".gchecked a").getAttribute("href")) === "https://example.org/gooddog", "with only 1 scenario on it says Coming soon, with who checked it");
  await clean(p, "Alliance page");
  await ctx.close();
}

// ---------- the twins: two cockatiels that fly after the pointer ----------
{
  const painted = p => p.evaluate(() => { const c = document.querySelector("canvas.birds"); if (!c) return -1; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
  const { ctx, p } = await newPage(browser, { phone: false, birds: true });
  await p.goto(B); await wait(p, 600);
  const opt = p.locator("[data-birds-opt] button");
  ok((await p.locator("canvas.birds").count()) === 1 && await opt.isVisible() && (await opt.innerText()) === "Hide the animals", "on a computer the birds are on, with Hide the birds in the footer");
  for (let i = 0; i <= 20; i++) { await p.mouse.move(300 + i * 12, 200 + i * 6); await wait(p, 16); }
  await wait(p, 1500);
  ok(await painted(p) > 300, "they fly after the pointer and land beside it");
  const spotOf = () => p.evaluate(() => { const c = document.querySelector("canvas.birds"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3]) { sx += x; sy += y; n++; } return n ? [sx / n, sy / n] : null; });
  const here = await spotOf();
  await p.goto(B + "privacy/"); await wait(p, 500);
  const there = await spotOf();
  ok(here && there && Math.hypot(here[0] - there[0], here[1] - there[1]) < 12, "on the next page they're in the same spot, beside the pointer");
  // the first bird's middle, from the drawing: right of the pointer's last spot
  const target = await p.evaluate(() => { const c = document.querySelector("canvas.birds"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < c.height; y++) for (let x = 560; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3]) { sx += x; sy += y; n++; } return n ? [sx / n, sy / n] : null; });
  const from = [540, 320];
  for (let i = 1; i <= 40; i++) { await p.mouse.move(from[0] + (target[0] - from[0]) * i / 40, from[1] + (target[1] - from[1]) * i / 40); await wait(p, 30); }
  await wait(p, 200);
  ok((await p.evaluate(() => document.documentElement.style.cursor)) === "pointer", "moving slowly onto a bird: it waits, and the pointer becomes a hand");
  await p.mouse.down(); await p.mouse.up(); await wait(p, 3000);
  ok(await painted(p) === 0 && /flew off.*refresh/.test(await p.locator(".birdtoast").innerText()), "clicking it sends them off until the page is refreshed, and says so");
  ok((await p.evaluate(() => localStorage.getItem("tt-birds"))) === null, "shooing them isn't remembered");
  await p.goto(B); await wait(p, 2500);
  ok(await painted(p) > 300, "on the next page they fly back in, without the mouse moving");
  await p.reload(); await wait(p, 600);
  for (let i = 0; i <= 10; i++) { await p.mouse.move(300 + i * 15, 300); await wait(p, 16); }
  await wait(p, 1200);
  ok(await painted(p) > 300, "after a refresh they're back");
  await opt.click(); await wait(p, 300);
  ok(await painted(p) === 0 && (await opt.innerText()) === "Show the animals" && (await p.evaluate(() => localStorage.getItem("tt-birds"))) === "off", "Hide the animals hides them, and the choice is kept on this device");
  await p.reload(); await wait(p, 600); await p.mouse.move(400, 300); await wait(p, 600);
  ok(await painted(p) === 0 && (await opt.innerText()) === "Show the animals", "still hidden after a refresh");
  await opt.click(); await p.mouse.move(420, 320); await wait(p, 1500);
  ok(await painted(p) > 300, "Show the birds brings them back");
  ok(!p.errs.length && !(await overflow(p)), "birds: no errors, and the page doesn't get wider" + errors(p));
  await ctx.close();
}
{
  // while the mouse rests they perch on the page (a photo, a card or a heading), not just the bottom of the screen.
  // Fixed "randomness" so the timing is known: 6 s until they rest, 9 s where they are, then a flight to a perch.
  const { ctx, p } = await newPage(browser, { phone: false, birds: true, init: "Math.random = () => 0.5" });
  await p.goto(B + "animal-guardian-alliance/"); await wait(p, 800);
  for (let i = 0; i <= 10; i++) { await p.mouse.move(300 + i * 20, 400); await wait(p, 16); }
  await wait(p, 19000);
  const perch = await p.evaluate(() => document.querySelector("canvas.birds").dataset.perch);
  const low = await p.evaluate(() => { const c = document.querySelector("canvas.birds"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let sy = 0, n = 0;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3]) { sy += y; n++; } return n ? sy / n / devicePixelRatio : null; });
  ok(["heading", "box", "photo"].includes(perch) && low !== null && low < 900 - 70, `while the mouse rests they fly to a perch on the page (${perch}), not the bottom of the screen`);
  await ctx.close();
}
{
  const { ctx, p } = await newPage(browser, { phone: false, birds: true, ctxOpts: { reducedMotion: "reduce" } });
  await p.goto(B); await wait(p, 600); await p.mouse.move(400, 300); await wait(p, 600);
  ok((await p.locator("[data-birds-opt] button").innerText()) === "Show the animals" && (await p.evaluate(() => { const c = document.querySelector("canvas.birds"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; return d.some(x => x); })) === false,
    "a device that asks for less motion starts with them hidden, and can show them");
  await ctx.close();
}
{
  // on a phone: no pointer to chase, so they perch, fly to where you tap an empty spot, and a tap on a bird shoos them
  const painted = (p, box) => p.evaluate(b => { const c = document.querySelector("canvas.birds"); if (!c) return -1; const r = devicePixelRatio, d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0, sx = 0, sy = 0; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3]) { const X = x / r, Y = y / r; if (!b || (X >= b[0] && X <= b[2] && Y >= b[1] && Y <= b[3])) { n++; sx += X; sy += Y; } }
    return n ? { n, x: sx / n, y: sy / n } : { n: 0 }; }, box || null);
  const { ctx, p } = await newPage(browser, { birds: true });
  await p.goto(B); await wait(p, 1200);
  ok((await p.locator("canvas.birds").count()) === 1 && await p.locator("[data-birds-opt]").isVisible() && (await painted(p)).n > 200, "on a phone the birds are there too, perched, with Hide the birds in the footer");
  // an empty spot: on the page's main heading, which doesn't move as the lists load in below it
  await p.goto(B + "privacy/"); await wait(p, 1200);
  const spot = await p.evaluate(() => { const r = document.querySelector("main h1").getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; });
  await p.touchscreen.tap(spot[0], spot[1]); await wait(p, 1600);
  const near = await painted(p, [spot[0] - 60, spot[1] - 110, spot[0] + 120, spot[1] + 20]);
  ok(near.n > 200, "tapping an empty spot calls them: they fly over and land just above the tap");
  const first = await painted(p, [spot[0] - 15, spot[1] - 70, spot[0] + 45, spot[1] - 15]);   // the first bird lands just above and right of the tap
  await p.touchscreen.tap(first.x, first.y); await wait(p, 3000);
  ok((await painted(p)).n === 0 && /flew off/.test(await p.locator(".birdtoast").innerText()), "tapping a bird sends them off until the page is refreshed");
  ok(!p.errs.length && !(await overflow(p)), "birds on a phone: no errors, and the page doesn't get wider" + errors(p));
  await ctx.close();
}
{
  const { ctx, p } = await newPage(browser, { phone: false, birds: true });
  await p.goto(B + "edit/"); await wait(p, 500);
  ok((await p.locator("canvas.birds").count()) === 0, "the edit page has no birds");
  await ctx.close();
}

// ---------- the dogs on the cards ----------
{
  const dogPaint = (p, box) => p.evaluate(b => { const c = document.querySelector("canvas.dogs"); if (!c) return -1; const r = devicePixelRatio, d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3]) { const X = x / r, Y = y / r; if (!b || (X >= b[0] && X <= b[2] && Y >= b[1] && Y <= b[3])) n++; } return n; }, box || null);
  const centre = async loc => { await loc.evaluate(el => el.scrollIntoView({ block: "center" })); await wait(p, 300); return loc.boundingBox(); };
  const { ctx, p } = await newPage(browser, { phone: false, birds: true });
  await p.goto(B + "animals/"); await wait(p, 900);
  const dogCard = p.locator('.pet[data-species="dog"]').first();
  let box = await centre(dogCard);
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 }); await wait(p, 1300);
  ok(await dogPaint(p, [box.x, box.y + 3, box.x + box.width, box.y + 16]) > 0, "walking, the dog leaves paw prints along the top of the card");
  await wait(p, 900);
  ok(await dogPaint(p, [box.x - 20, box.y - 100, box.x + box.width + 20, box.y + 10]) > 120 && (await dogCard.getAttribute("data-dog-on")) !== null, "resting on a dog's card brings a dog out onto the top of it");
  await p.mouse.move(5, 5, { steps: 2 }); await wait(p, 3500);
  ok(await dogPaint(p) === 0 && (await dogCard.getAttribute("data-dog-on")) === null, "moving off the card, the dog trots away");
  const cat = p.locator('.pet[data-species="cat"]').first();
  box = await centre(cat);
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 }); await wait(p, 1600);
  ok(await dogPaint(p) === 0, "a cat's card gets no dog");
  box = await centre(dogCard);
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 }); await wait(p, 1600);
  await p.mouse.down(); await p.mouse.up(); await wait(p, 500);
  ok((await p.locator("dialog#journey[open]").count()) === 1 && await dogPaint(p) === 0, "with a dog on it the card still clicks open, and the dog goes while the window is open");
  await p.keyboard.press("Escape"); await wait(p, 300);
  await p.locator("[data-birds-opt] button").click(); await wait(p, 300);
  box = await centre(dogCard);
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 }); await wait(p, 1800);
  ok(await dogPaint(p) === 0 && (await p.locator("[data-birds-opt] button").innerText()) === "Show the animals", "Hide the animals keeps the dogs away too");
  ok(!p.errs.length && !(await pwned(p)), "dogs: no errors" + errors(p));
  await ctx.close();
}
{
  const { ctx, p } = await newPage(browser, { birds: true });
  await p.goto(B + "animals/"); await wait(p, 900);
  await p.locator('.pet[data-species="dog"]').first().evaluate(el => el.scrollIntoView({ block: "center" })); await wait(p, 2500);
  const n = await p.evaluate(() => { const c = document.querySelector("canvas.dogs"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 8) if (d[i]) k++; return k; });
  ok(n > 50 && !(await overflow(p)) && !p.errs.length, "on a phone, a dog hops onto a dog card as it comes into view" + errors(p));
  await ctx.close();
}
for (const [when, dressed] of [[new Date("2026-12-15T12:00:00"), true], [new Date("2026-11-15T12:00:00"), false]]) {   // December outfits
  const { ctx, p } = await newPage(browser, { phone: false, birds: true });
  await p.clock.setFixedTime(when);
  await p.goto(B + "animals/"); await wait(p, 900);
  const card = p.locator('.pet[data-species="dog"]').first();
  await card.evaluate(el => el.scrollIntoView({ block: "center" })); await wait(p, 300);
  const box = await card.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 }); await wait(p, 1300);
  const dress = await p.evaluate(() => document.querySelector("canvas.dogs").dataset.dress);
  ok(dressed ? ["hat", "antlers", "scarf"].includes(dress) : dress === undefined, dressed ? `in December the card dogs dress up (this one: ${dress})` : "the rest of the year they don't" + errors(p));
  await ctx.close();
}

{   // the holiday card on a phone
  const { ctx, p } = await newPage(browser, {});
  await p.clock.setFixedTime(new Date("2026-12-15T12:00:00"));
  await p.goto(B); await wait(p, 600);
  await p.locator("#holiday-safety summary").click(); await wait(p, 200);
  ok(await p.locator("#holiday-safety").isVisible() && !(await overflow(p)) && !p.errs.length, "on a phone in December, the holiday card shows and fits, opened up" + errors(p));
  await ctx.close();
}

// ---------- fetch: a click on empty space throws a ball, and a dog fetches it ----------
{
  // a spot on the screen with nothing under it: no words, nothing clickable, no pictures
  const emptySpot = p => p.evaluate(() => {
    for (let y = 160; y < innerHeight - 120; y += 23) for (let x = 6; x < innerWidth - 6; x += 29) {
      const el = document.elementFromPoint(x, y);
      if (!el || el.closest("a, button, input, select, textarea, label, summary, img, svg, picture, canvas, dialog, [tabindex]:not([tabindex='-1'])") || getComputedStyle(el).cursor === "pointer") continue;
      const c = document.caretRangeFromPoint(x, y);
      if (c && c.startContainer.nodeType === 3) { const r = document.createRange(), n = c.startContainer, i = Math.min(c.startOffset, n.length - 1); if (i >= 0) { r.setStart(n, Math.max(0, i - 1)); r.setEnd(n, Math.min(n.length, i + 1)); if ([...r.getClientRects()].some(q => x >= q.left - 8 && x <= q.right + 8 && y >= q.top - 6 && y <= q.bottom + 6)) continue; } }
      return { x, y };
    }
    return null;
  });
  const fetchIs = p => p.evaluate(() => document.querySelector("canvas.dogs").dataset.fetch || "");
  const until = async (p, test, ms) => { const seen = []; for (let t = 0; t < ms; t += 100) { const s = await fetchIs(p); seen.push(s); if (test(s)) return seen; await wait(p, 100); } return seen; };
  const { ctx, p } = await newPage(browser, { phone: false, birds: true });
  await p.goto(B + "privacy/"); await wait(p, 700);
  const words = await p.locator("main p").first().boundingBox();
  await p.mouse.click(words.x + 12, words.y + 8); await wait(p, 600);
  ok(await fetchIs(p) === "", "clicking on words doesn't throw anything (people click there to select)");
  const at = await emptySpot(p);
  ok(!!at, "found an empty spot to click");
  await p.mouse.click(at.x, at.y);
  let seen = await until(p, s => s === "run", 2000);
  ok(seen.includes("run"), "a click on an empty spot throws a ball, and a dog runs out for it");
  seen = await until(p, s => s === "proud" || s === "off", 12000);
  ok(seen.includes("grab") || seen.includes("proud") || seen.includes("off"), "it picks the ball up");
  await p.mouse.click(at.x, at.y); await wait(p, 200);
  ok(["proud", "off"].includes(await fetchIs(p)), "a click while it's out fetching doesn't start another");
  seen = await until(p, s => s === "", 15000);
  const bottom = await p.evaluate(() => { const c = document.querySelector("canvas.dogs"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 8) if (d[i]) k++; return k; });
  ok(seen[seen.length - 1] === "" && bottom === 0, "and trots back off the screen with it");
  await p.locator("[data-birds-opt] button").click(); await wait(p, 300);
  await p.mouse.click(at.x, at.y); await wait(p, 800);
  ok(await fetchIs(p) === "", "with the animals hidden, there's no fetch");
  ok(!p.errs.length && !(await overflow(p)), "fetch: no errors" + errors(p));
  await ctx.close();
  for (const [when, toy] of [[new Date("2026-12-15T12:00:00"), "present"], [new Date("2026-11-15T12:00:00"), "ball"]]) {
    const { ctx, p } = await newPage(browser, { phone: false, birds: true });
    await p.clock.setFixedTime(when);
    await p.goto(B + "privacy/"); await wait(p, 700);
    const spot = await emptySpot(p);
    await p.mouse.click(spot.x, spot.y); await wait(p, 300);
    ok(await p.evaluate(() => document.querySelector("canvas.dogs").dataset.toy) === toy, toy === "present" ? "in December, it's a wrapped present to fetch" : "the rest of the year, it's the ball" + errors(p));
    await ctx.close();
  }
}
{
  const { ctx, p } = await newPage(browser, { birds: true });
  await p.goto(B + "privacy/"); await wait(p, 700);
  const at = await p.evaluate(() => {
    for (let y = 160; y < innerHeight - 120; y += 17) for (let x = 3; x < innerWidth - 3; x += 7) {
      const el = document.elementFromPoint(x, y);
      if (!el || el.closest("a, button, input, img, svg, canvas, label") || getComputedStyle(el).cursor === "pointer") continue;
      const c = document.caretRangeFromPoint(x, y);
      if (c && c.startContainer.nodeType === 3) { const r = document.createRange(), n = c.startContainer, i = Math.min(c.startOffset, n.length - 1); if (i >= 0) { r.setStart(n, Math.max(0, i - 1)); r.setEnd(n, Math.min(n.length, i + 1)); if ([...r.getClientRects()].some(q => x >= q.left - 8 && x <= q.right + 8 && y >= q.top - 6 && y <= q.bottom + 6)) continue; } }
      return { x, y };
    }
    return null;
  });
  await p.touchscreen.tap(at.x, at.y);
  let s = ""; for (let t = 0; t < 2000 && s !== "run"; t += 100) { s = await p.evaluate(() => document.querySelector("canvas.dogs").dataset.fetch || ""); if (s !== "run") await wait(p, 100); }
  ok(s === "run" && !(await overflow(p)) && !p.errs.length, "on a phone, a tap on an empty spot throws the ball too" + errors(p));
  await ctx.close();
}

// ---------- the Willow Woods horse: the page sits still, and a horse gallops across and rears ----------
{
  const horseIs = p => p.evaluate(() => { const c = document.querySelector("canvas.horse"); return c ? c.dataset.horse || "" : null; });
  const until = async (p, test, ms) => { const seen = []; for (let t = 0; t < ms; t += 100) { const s = await horseIs(p); seen.push(s); if (test(s)) return seen; await wait(p, 100); } return seen; };
  const ink = p => p.evaluate(() => { const c = document.querySelector("canvas.horse"), r = devicePixelRatio, d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let top = 1e9, n = 0;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3] > 40) { n++; if (y < top) top = y; } return { n, top: top / r }; });
  let { ctx, p } = await newPage(browser, { phone: false, birds: true });
  await p.clock.setFixedTime(new Date("2026-11-15T12:00:00"));
  await p.goto(B + "privacy/"); await wait(p, 300);
  ok(await horseIs(p) === null, "other pages have no horse");
  await p.goto(B + "willow-woods/"); await wait(p, 2500);
  ok(await horseIs(p) === "", "on Willow Woods, no horse while the page has only just been still");
  let seen = await until(p, s => s === "rear", 9000);
  ok(seen.includes("in") && seen.includes("rear"), "once the page sits still, a horse gallops in and rears up");
  ok(await p.evaluate(() => document.querySelector("canvas.horse").dataset.kind) === "horse", "outside December it's a horse");
  const up = await ink(p), headerBottom = await p.evaluate(() => document.querySelector("body > header").getBoundingClientRect().bottom);
  ok(up.n > 200 && up.top >= headerBottom, `it's drawn on the screen, below the menu bar (top ${Math.round(up.top)}, bar ends ${Math.round(headerBottom)})`);
  seen = await until(p, s => s === "", 9000);
  ok(seen.includes("out") && seen[seen.length - 1] === "", "then it gallops off the other side");
  await p.mouse.move(400, 400); await p.mouse.move(420, 410); await wait(p, 6000);
  ok(await horseIs(p) === "", "another can't come for a while, even after moving and sitting still again");
  await p.locator("[data-birds-opt] button").click(); await wait(p, 200);
  await p.reload(); await wait(p, 6500);
  ok(await horseIs(p) === "" && (await ink(p)).n === 0, "with the animals hidden, no horse");
  ok(!p.errs.length && !(await overflow(p)), "horse: no errors" + errors(p));
  await ctx.close();
  ({ ctx, p } = await newPage(browser, { birds: true }));
  await p.clock.setFixedTime(new Date("2026-12-15T12:00:00"));
  await p.goto(B + "willow-woods/");
  seen = await until(p, s => s === "in" || s === "settle" || s === "rear", 8000);
  ok(seen.some(s => s), "on a phone, a horse comes too" + errors(p));
  ok(await p.evaluate(() => document.querySelector("canvas.horse").dataset.kind) === "reindeer", "and in December it's a reindeer" + errors(p));
  await ctx.close();
}

// ---------- more critters: December hats and snow, the goal-bar dog, the footer cat, and a calm page ----------
{
  const count = (p, sel, box, test, step = 2) => p.evaluate(([sel, b, test, step]) => { const c = document.querySelector(sel); if (!c) return -1; const r = devicePixelRatio, d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0;
    const pass = new Function("r", "g", "b", "a", "return " + (test || "a > 0"));
    for (let y = 0; y < c.height; y += step) for (let x = 0; x < c.width; x += step) { const i = (y * c.width + x) * 4; if (!d[i + 3]) continue; const X = x / r, Y = y / r; if (b && !(X >= b[0] && X <= b[2] && Y >= b[1] && Y <= b[3])) continue; if (pass(d[i], d[i + 1], d[i + 2], d[i + 3])) n++; } return n; }, [sel, box || null, test || null, step]);
  const RED = "r > 170 && g < 90 && b < 90";
  // December
  let { ctx, p } = await newPage(browser, { phone: false, birds: true });
  await p.clock.setFixedTime(new Date("2026-12-15T12:00:00"));
  await p.goto(B); await wait(p, 600);
  for (let i = 0; i <= 15; i++) { await p.mouse.move(300 + i * 15, 320); await wait(p, 16); }
  await wait(p, 1500);
  ok(await count(p, "canvas.birds", null, RED, 1) > 20, "in December the twins wear Santa hats");
  ok(await count(p, "canvas.critters") > 20, "and snow falls on the home page");
  ok(await p.locator("header .xlights span").count() > 10, "colored lights hang along the menu bar");
  ok(Number(await p.evaluate(() => document.querySelector("canvas.critters").dataset.pines || 0)) > 0, "snowy pines stand in the clear space at the bottom of the top section");
  const card = p.locator("#holiday-safety");
  ok(await card.isVisible() && /Keeping pets safe this holiday season/.test(await card.innerText()) && /Poison Control/.test(await card.innerText()), "the holiday pet safety card shows near the top, with the emergency line");
  ok(!(await card.locator("text=lilies are very dangerous").isVisible()), "its full list of tips starts folded away");
  await card.locator("summary").click(); await wait(p, 200);
  ok(await card.locator("text=lilies are very dangerous").isVisible(), "and opens with one tap");
  ok(await card.evaluate(el => getComputedStyle(el).backgroundColor === "rgb(251, 247, 239)" && getComputedStyle(el.querySelector(".xband")).backgroundColor === "rgb(47, 93, 58)"
    && getComputedStyle(el.querySelector("h2")).color === "rgb(255, 255, 255)" && getComputedStyle(el.querySelector("h3")).color === "rgb(158, 42, 43)"
    && getComputedStyle(el.querySelector("li")).color === "rgb(26, 26, 26)" && getComputedStyle(el).borderTopColor === "rgb(201, 162, 39)"), "in Taea's holiday colors: cream, an evergreen heading band, cranberry labels, gold lines");
  const candy = await p.evaluate(() => { document.body.insertAdjacentHTML("beforeend", '<div class="goal" id="tgoal"><div class="track"><div class="fill" style="width:50%"></div></div></div>'); return getComputedStyle(document.querySelector("#tgoal .fill")).backgroundImage; });
  ok(/repeating-linear-gradient/.test(candy), "the goal bars get candy cane stripes");
  await p.evaluate(() => scrollTo(0, document.querySelector("body > footer").getBoundingClientRect().top + scrollY - innerHeight * 0.6)); await wait(p, 800);
  ok(await p.evaluate(() => document.querySelector("canvas.critters").dataset.box) === "1", "the footer cat naps in a gift box");
  ok(await p.evaluate(() => document.querySelector("canvas.critters").dataset.tree) === "1", "under a decorated Christmas tree");
  await p.locator("[data-birds-opt] button").click(); await wait(p, 300);
  ok(await p.locator("header .xlights").count() === 0, "Hide the animals takes the lights down too");
  await ctx.close();
  // any other month
  ({ ctx, p } = await newPage(browser, { phone: false, birds: true }));
  await p.clock.setFixedTime(new Date("2026-11-15T12:00:00"));
  await p.goto(B); await wait(p, 600);
  for (let i = 0; i <= 15; i++) { await p.mouse.move(300 + i * 15, 320); await wait(p, 16); }
  await wait(p, 1500);
  ok(await count(p, "canvas.birds", null, RED, 1) === 0 && await count(p, "canvas.critters") === 0, "the rest of the year: no hats, no snow");
  ok(await p.locator("header .xlights").count() === 0 && !(await p.evaluate(() => document.documentElement.classList.contains("tt-december"))), "and no lights or candy cane bars");
  ok(!(await p.locator("#holiday-safety").isVisible()), "and no holiday safety card");
  await p.evaluate(() => scrollTo(0, document.querySelector("body > footer").getBoundingClientRect().top + scrollY - innerHeight * 0.6)); await wait(p, 800);
  ok(await p.evaluate(() => { const c = document.querySelector("canvas.critters").dataset; return !c.tree && !c.pines && !c.box; }), "and no trees or gift box");
  await ctx.close();
  // the shelter goal bars
  ({ ctx, p } = await newPage(browser, { phone: false, birds: true }));
  await p.goto(B + "shelter-goals/"); await wait(p, 700);
  const fill = p.locator(".goal .track .fill").first();
  await fill.evaluate(el => el.scrollIntoView({ block: "center" })); await wait(p, 500);
  const mid = parseFloat(await fill.evaluate(el => el.style.width));
  const tb = await fill.evaluate(el => { const r = el.parentElement.getBoundingClientRect(); return [r.left - 20, r.top - 40, r.right + 20, r.top + 4]; });
  ok(await count(p, "canvas.dogs", tb) > 10, "a shelter goal bar fills up with a little dog running along it");
  await wait(p, 6500);
  const end = parseFloat(await fill.evaluate(el => el.style.width));
  ok(end > mid && end > 0 && await count(p, "canvas.dogs", tb) === 0, `then the bar is full to its number (${end}%) and the dog has gone`);
  await ctx.close();
  ({ ctx, p } = await newPage(browser, { phone: false }));
  await p.goto(B + "shelter-goals/"); await wait(p, 700);
  ok(parseFloat(await p.locator(".goal .track .fill").first().evaluate(el => el.style.width)) === end, "with the animals hidden, the bar is simply full, to the same number");
  await ctx.close();
  // the footer cat
  ({ ctx, p } = await newPage(browser, { phone: false, birds: true }));
  await p.goto(B + "privacy/"); await wait(p, 600);
  await p.evaluate(() => scrollTo(0, document.querySelector("body > footer").getBoundingClientRect().top + scrollY - innerHeight * 0.6)); await wait(p, 1200);
  const fb = await p.evaluate(() => { const r = document.querySelector("body > footer").getBoundingClientRect(); return [r.right - 260, r.top - 80, r.right, r.top + 4]; });
  ok(await count(p, "canvas.critters", fb) > 20, "a cat naps on top of the footer, and wakes when you scroll down to it");
  // the birds chase the pointer right up to the cat: it springs up and swats, and they flutter off
  await wait(p, 5000);
  ok(await p.evaluate(() => document.querySelector("canvas.critters").dataset.cat) === "asleep", "the cat has curled back up");
  const catAt = await p.evaluate(() => { const r = document.querySelector("body > footer").getBoundingClientRect(); return { x: r.right - Math.min(150, innerWidth * 0.2), y: r.top }; });
  const states = [];
  for (let i = 0; i <= 40; i++) {
    await p.mouse.move(catAt.x - 260 + i * 6, catAt.y - 30); await wait(p, 50);
    states.push(await p.evaluate(() => document.querySelector("canvas.critters").dataset.cat));
  }
  ok(states.includes("batting"), "when the birds come too close, the cat springs up and swats at them");
  // the pointer stays right by the cat, but the birds keep away for a while
  for (let i = 0; i < 25; i++) { await p.mouse.move(catAt.x - 40 + (i % 2) * 12, catAt.y - 30); await wait(p, 100); }
  const away = await p.evaluate(([x, y]) => window.ttBirds.where().map(b => Math.round(Math.hypot(b.x - x, b.y - y))), [catAt.x, catAt.y - 22]);
  ok(away.length === 2 && Math.min(...away) > 200, `they fly well away from it, even with the pointer still beside the cat (${away} px away)`);
  ok(await p.evaluate(() => document.querySelector("canvas.critters").dataset.cat) !== "batting", "and it stops swatting, and settles back down");
  ok(!p.errs.length, "critters: no errors" + errors(p));
  await ctx.close();
  // a calm page
  ({ ctx, p } = await newPage(browser, { phone: false, birds: true }));
  await p.goto(B + "care-for-yourself/"); await wait(p, 600);
  ok((await p.locator("canvas.birds, canvas.dogs, canvas.critters").count()) === 0, "Caring for Yourself stays calm: no animals");
  await ctx.close();
}

// ---------- the message forms ----------
{
  const { ctx, p, sb } = await open("help/");
  const form = p.locator('form[data-form="footer"]:has(input[name="topic"][value="help"])');
  await form.locator('[name="name"]').fill("Pat"); await form.locator('[name="email"]').fill("pat@example.com"); await form.locator('[name="body"]').fill("My dog needs food");
  await form.locator('[type="submit"]').click(); await wait(p, 700);
  const s = sb.log.find(l => l.submit)?.submit;
  ok(s && s.p_topic === "help" && s.p_email === "pat@example.com" && s.p_body === "My dog needs food" && s.p_page === "/help/", "the help form sends to the inbox, with the page it came from");
  ok(/will see this/.test(await form.locator(".formmsg").innerText()) && (await form.locator('[name="body"]').inputValue()) === "", "it says thanks and clears");
  await form.locator('[name="email"]').fill("bot@example.com"); await form.locator('[name="website"]').evaluate(i => { i.value = "spam"; });
  await form.locator('[type="submit"]').click(); await wait(p, 500);
  ok(sb.log.filter(l => l.submit).length === 1, "a bot filling the hidden box gets thanks, but nothing is sent");
  await ctx.close();
}
{
  const { ctx, p, sb } = await open("partner/");
  const form = p.locator('form[data-form="partner"]');
  await form.locator('[name="email"]').fill("dir@example.org");
  const boxes = form.locator('[name="want"]');
  if (await boxes.count()) { await boxes.nth(0).check(); await boxes.nth(1).check(); }
  const required = form.locator("input[required]:not([type=email]):not([type=checkbox]), textarea[required]");
  for (let i = 0; i < await required.count(); i++) await required.nth(i).fill("Test");
  await form.locator('[type="submit"]').click(); await wait(p, 700);
  const s = sb.log.find(l => l.submit)?.submit;
  ok(s && s.p_topic === "partner" && Array.isArray(s.p_details.want) && s.p_details.want.length === 2, "the partner form sends what they're interested in, as a list");
  await ctx.close();
}
for (const [why, body, says] of [["too many", "slow down", /a lot of messages/], ["a bad email", "bad email", /doesn't look right/], ["the server failing", "boom", /Couldn't send right now/]]) {
  const { ctx, p } = await open("ask/", { sb: fakeSupabase({ submitReply: { status: 400, body: { message: body } } }) });
  const form = p.locator('form[data-form="request"]');
  await form.locator('[name="email"]').fill("x@example.com");
  await form.locator('[name="kind"]').first().check();
  const required = form.locator("textarea[required], input[required]:not([type=email]):not([type=checkbox]):not([type=radio])");
  for (let i = 0; i < await required.count(); i++) await required.nth(i).fill("Test");
  await form.locator('[type="submit"]').click(); await wait(p, 600);
  ok(says.test(await form.locator(".formmsg").innerText()) && await form.locator('[type="submit"]').isEnabled(), `a form answer for ${why} says so, and the button works again`);
  await ctx.close();
}

// ---------- Send a Video: links to videos for reaction episodes ----------
{
  const { ctx, p, sb } = await open("send-a-video/");
  await clean(p, "send a video");
  const form = p.locator("form[data-video-form]");
  ok((await form.locator('[name="url"][type="url"][required]').count()) === 1 && (await form.locator('[name="email"][required]').count()) === 1 && (await form.locator('[type="checkbox"][required]').count()) === 3,
    "the form asks for a link and an email, and the three boxes must be ticked");
  ok(!(await form.locator('input[type="file"]').count()) && /not the video file/.test(await form.innerText()), "it asks for a link, never the file");
  ok(/Anyone with the link/.test(await p.locator("#how").innerText()) && /Unlisted/.test(await p.locator("#how").innerText()), "and explains how to share one");
  await form.locator('[name="url"]').fill(" https://example.org/watch?v=1 "); await form.locator('[name="made_by"]').fill("Me");
  await form.locator('[name="credit"]').fill("Sam"); await form.locator('[name="note"]').fill("Skip to 0:45");
  await form.locator('[name="email"]').fill("sam@example.com");
  for (const n of ["own", "react", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[type="submit"]').click(); await wait(p, 700);
  const v = sb.log.find(l => l.video)?.video;
  ok(v && v.p_url === "https://example.org/watch?v=1" && v.p_email === "sam@example.com" && v.p_made_by === "Me" && v.p_credit === "Sam" && v.p_note === "Skip to 0:45" && v.p_own_or_ok === true && v.p_react_ok === true,
    "it sends the link, who made it, the credit, the note, the email and both yeses to submit_video: " + JSON.stringify(v));
  ok(!sb.log.some(l => l.submit), "and nothing to the message inbox");
  ok(/Your video reached/.test(await form.locator(".formmsg").innerText()) && (await form.locator('[name="url"]').inputValue()) === "" && sb.D.video_submissions.length === 3, "it says thank you and clears");
  await form.locator('[name="url"]').fill("https://example.org/2"); await form.locator('[name="email"]').fill("bot@example.com");
  for (const n of ["own", "react", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[name="website"]').evaluate(i => { i.value = "spam"; });
  await form.locator('[type="submit"]').click(); await wait(p, 500);
  ok(sb.log.filter(l => l.video).length === 1 && /Your video reached/.test(await form.locator(".formmsg").innerText()), "a bot filling the hidden box gets thanks, but nothing is sent");
  ok(!p.errs.length, "send a video: no errors" + errors(p));
  await ctx.close();
}
for (const [why, body, says] of [["too many", "slow down", /a lot of videos/], ["a bad link", "bad link", /should start with https/], ["a bad email", "bad email", /doesn't look right/], ["missing yeses", "needs ok", /tick the boxes/], ["the server failing", "boom", /Couldn't send right now/]]) {
  const { ctx, p } = await open("send-a-video/", { sb: fakeSupabase({ videoReply: { status: 400, body: { message: body } } }) });
  const form = p.locator("form[data-video-form]");
  await form.locator('[name="url"]').fill("https://example.org/v"); await form.locator('[name="email"]').fill("x@example.com");
  for (const n of ["own", "react", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[type="submit"]').click(); await wait(p, 600);
  ok(says.test(await form.locator(".formmsg").innerText()) && await form.locator('[type="submit"]').isEnabled(), `the video form's answer for ${why} says so, and the button works again`);
  await ctx.close();
}

// ---------- A Place for the Lost: the memorial wall ----------
{
  const { ctx, p, sb } = await open("a-place-for-the-lost/");
  await clean(p, "a place for the lost");
  const sitemap = fs.readFileSync(new URL("../_site/sitemap.xml", import.meta.url), "utf8");
  ok((await p.locator('meta[name="robots"][content*="noindex"]').count()) === 1 && !/a-place-for-the-lost/.test(sitemap) && !(await p.locator('a[href*="a-place-for-the-lost"]').count()),
    "the page is kept out of search engines, the sitemap and the menu: only its link finds it");
  const names = sel => p.$$eval(sel + " .lost-name", hs => hs.map(x => x.textContent));
  const ours = await names("[data-lost-ours]"), wall = await names("[data-lost-wall]");
  ok(ours.length === 2 && ours[0] === "Old Blue" + XSS && ours[1] === "Pickles", "ours sit at the top, in her order, the names as plain text: " + ours.join(" | "));
  ok(wall.join("|") === "Biscuit Two|Mittens", "the wall shows the approved ones, newest first, without hidden ones or a photo that isn't a real link: " + wall.join(" | "));
  ok(await p.locator("[data-lost-ours]").evaluate(el => el.getBoundingClientRect().top) < await p.locator("[data-lost-wall]").evaluate(el => el.getBoundingClientRect().top), "ours come above everything visitors sent");
  ok(/open-intake shelters/.test(await text(p, ".lost-intro")), "her words sit beside ours");
  ok(await p.locator("[data-lost-empty]").isHidden(), "the wall isn't called empty when it has someone on it");
  ok(!/\d+\s*(comment|memorial|word|pet|animal|view|like|heart|visit)/i.test(await text(p, "main")) && !(await p.locator("main .count, main [data-count]").count()), "nothing on the page is counted or ranked");
  const grief = p.locator('[data-lost-links="grief"]');
  ok((await grief.locator("li").count()) === 1 && /Pet Loss Support Helpline<img/.test(await grief.innerText()) && !/Hidden helpline/.test(await grief.innerText()), "the grief links she's turned on, as plain text");
  ok((await grief.locator('a[href="tel:5085550100"]').count()) === 1 && (await grief.locator('a[href="https://example.org/helpline"][target="_blank"]').count()) === 1, "a helpline's number can be tapped to call, and its link opens in a new tab");
  ok(/Caring for Yourself/.test(await text(p, "#grief")), "and it points to Caring for Yourself for more");
  ok(await p.locator("[data-lost-books]").isVisible() && await p.locator("[data-lost-books-link]").isVisible() && /The Goodbye Book<img/.test(await text(p, "[data-lost-books]"))
    && !(await p.locator("[data-lost-books] a").count()), "the books section shows once there's a book, a javascript: link isn't a link");
  // one animal, opened
  await p.locator("[data-lost-ours] .lost-open").first().click(); await wait(p, 400);
  const dlg = p.locator("#lost-dlg");
  ok(await dlg.isVisible() && (await dlg.locator("h2").innerText()) === "Old Blue" + XSS && (await dlg.locator(".lost-full p").count()) === 2, "Read more opens their whole story, as plain text");
  ok(/#m-11111111-1111-4111-8111-111111111111$/.test(p.url()), "with its own link");
  const words = await dlg.locator(".lost-words li").allInnerTexts();
  ok(words.length === 1 && /Run free, sweet boy\.<img/.test(words[0]) && /Jess<img/.test(words[0]), "only the words she approved show, as plain text: " + words.join(" | "));
  const say = dlg.locator("form[data-lost-say]");
  await say.locator('[name="body"]').fill("  Rest easy, friend.  "); await say.locator('[name="name"]').fill("Sam");
  await say.locator('[type="submit"]').click(); await wait(p, 600);
  const w = sb.log.find(l => l.lostword)?.lostword;
  ok(w && w.p_memorial === "11111111-1111-4111-8111-111111111111" && w.p_body === "Rest easy, friend." && w.p_name === "Sam", "leaving a few words sends them for that animal: " + JSON.stringify(w));
  ok(/received, and they're waiting for approval/.test(await say.locator(".formmsg").innerText()) && !(await say.locator('[name="body"]').inputValue()), "it says they're waiting for approval, with no date, and clears");
  ok((await dlg.locator(".lost-words li").count()) === 1 && sb.D.memorial_comments.at(-1).approved === false, "and they don't show until she approves them");
  await say.locator('[name="body"]').fill("Buy now"); await say.locator('[name="website"]').evaluate(i => { i.value = "spam"; });
  await say.locator('[type="submit"]').click(); await wait(p, 400);
  ok(sb.log.filter(l => l.lostword).length === 1, "a bot filling the hidden box sends nothing");
  await dlg.locator(".jclose").click(); await wait(p, 300);
  ok(await dlg.isHidden() && !/#m-/.test(p.url()), "closing it takes its link off the address");
  // sending a memorial
  const form = p.locator("form[data-lost-form]");
  ok((await form.locator('[name="image"][required]').count()) === 1 && (await form.locator('[name="name"][required]').count()) === 1 && (await form.locator('[name="story"][required]').count()) === 1
    && (await form.locator('[name="email"]:not([required])').count()) === 1 && (await form.locator('[type="checkbox"][required]').count()) === 2,
    "the form asks for one photo, their name and their story; the email is optional");
  await form.locator('[name="name"]').fill("Rusty"); await form.locator('[name="story"]').fill("He loved the beach.");
  for (const n of ["ok", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[type="submit"]').click(); await wait(p, 400);
  ok(await form.locator('[name="image"]').evaluate(i => !i.validity.valid) && !sb.log.some(l => l.memorial), "sending without a photo is stopped");
  await form.locator('[name="image"]').setInputFiles(fixture("photo-with-location.jpg")); await wait(p, 1200);
  await form.locator('[type="submit"]').click(); await wait(p, 1200);
  const m = sb.log.find(l => l.memorial);
  ok(m && m.memorial.name === "Rusty" && m.memorial.story === "He loved the beach." && m.memorial.email === "" && m.memorial.ok === "yes" && m.memorial.age === "yes", "it sends the photo, name and story, anonymously when no email is given");
  ok(m && m.image.jpeg && !m.image.exif && !m.image.gps, "the photo is redrawn first: no camera or location data");
  ok(/memorial was received, and it's waiting for approval/.test(await form.locator(".formmsg").innerText()) && (await p.locator("[data-lost-wall] .lost-card").count()) === 2,
    "it says it's waiting for approval, and nothing goes on the wall");
  ok(!p.errs.length && !(await pwned(p)), "a place for the lost: no errors" + errors(p));
  await ctx.close();
}
{
  // arriving on one animal's link opens them; words on hold never show
  const { ctx, p } = await open("a-place-for-the-lost/#m-33333333-3333-4333-8333-333333333333");
  ok(await p.locator("#lost-dlg").isVisible() && (await p.locator("#lost-dlg h2").innerText()) === "Mittens" && await p.locator("#lost-dlg .lost-words-wrap").isHidden(), "an animal's link opens their story; words on hold don't show");
  await ctx.close();
}
{
  const { ctx, p } = await open("a-place-for-the-lost/", { sb: fakeSupabase({ memorialReply: { status: 429, body: { error: "slow" } }, lostWordReply: { status: 400, body: { message: "slow down" } } }) });
  const form = p.locator("form[data-lost-form]");
  await form.locator('[name="name"]').fill("Rusty"); await form.locator('[name="story"]').fill("x");
  for (const n of ["ok", "age"]) await form.locator(`[name="${n}"]`).check();
  await form.locator('[name="image"]').setInputFiles(fixture("small.jpg")); await wait(p, 600);
  await form.locator('[type="submit"]').click(); await wait(p, 800);
  ok(/A lot of memorials/.test(await form.locator(".formmsg").innerText()), "too many memorials at once are told to try later");
  await p.locator("[data-lost-wall] .lost-open").first().click(); await wait(p, 300);
  const say = p.locator("form[data-lost-say]");
  await say.locator('[name="body"]').fill("Hi"); await say.locator('[type="submit"]').click(); await wait(p, 600);
  ok(/A lot of words/.test(await say.locator(".formmsg").innerText()) && await say.locator('[type="submit"]').isEnabled(), "and so are too many words at once");
  await ctx.close();
}
{
  const sb = fakeSupabase(); sb.D.memorials = []; sb.D.memorial_links = [];
  const { ctx, p } = await open("a-place-for-the-lost/", { sb });
  ok(await p.locator("[data-lost-empty]").isVisible() && await p.locator("[data-lost-books]").isHidden() && await p.locator("[data-lost-books-link]").isHidden(), "with nobody yet, the wall says so, and there's no books section");
  await clean(p, "an empty place for the lost");
  await ctx.close();
}

// ---------- wording saved on the edit page ----------
{
  const sb = fakeSupabase();
  const { ctx, p } = await open("", { sb });
  const key = await p.$eval("p[data-text], [data-t]", el => el.dataset.text || el.dataset.t);
  await ctx.close();
  sb.D.site_text.push({ key, body: "Brand new words " + '<img src=x onerror="window.__pwned=1">', updated_at: new Date().toISOString() });
  const again = await open("", { sb });
  const shown = await again.p.$eval(`[data-text="${key}"], [data-t="${key}"]`, el => el.textContent);
  ok(shown.startsWith("Brand new words <img"), "wording saved since the build shows straight away, as plain text: " + key);
  ok(!(await pwned(again.p)), "saved wording never runs as code");
  await again.ctx.close();
}

// ---------- when Supabase can't be reached ----------
{
  const { ctx, p } = await newPage(browser);
  await ctx.unroute(SB + "/**");
  await ctx.route(SB + "/**", r => r.fulfill({ status: 500, body: "down", headers: { "access-control-allow-origin": "*" } }));
  await p.goto(B + "animals/"); await wait(p, 2000);
  ok(/couldn't load right now/.test(await text(p, "[data-wall]")), "Happy Tales says it couldn't load, and invents nothing");
  await p.goto(B + "shelter-goals/"); await wait(p, 2000);
  ok(/couldn't load right now/.test(await text(p, '[data-goals="active"]')), "so do the shelter goals");
  ok(!p.errs.length, "and nothing breaks" + errors(p));
  await ctx.close();
}

// ---------- visitor counts ----------
const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const human = "Object.defineProperty(navigator, 'webdriver', { get: () => false })";
{
  const { ctx, p, sb } = await open("?from=TikTok", { init: human, ctxOpts: { userAgent: PHONE_UA } });
  const c = sb.log.find(l => l.count)?.count;
  ok(c && c.p_path === "/" && c.p_source === "tiktok", "a visit is counted with its page and where it came from: " + JSON.stringify(c));
  ok(!p.url().includes("from="), "and the ?from= tag is taken off the address");
  await ctx.close();
}
{
  const { ctx, sb } = await open("happy-tails", { init: human, ctxOpts: { userAgent: PHONE_UA } });
  const c = sb.log.find(l => l.count)?.count;
  ok(c && c.p_path === "/404" && c.p_missed === "/happy-tails", "a page that isn't there counts the address that was tried");
  await ctx.close();
}
{
  const { ctx, sb } = await open("", { init: human + "; localStorage.setItem('tt-no-count', '1')", ctxOpts: { userAgent: PHONE_UA } });
  ok(!sb.log.some(l => l.count), "a device set not to count isn't counted");
  await ctx.close();
}
{
  const { ctx, sb } = await open("");
  ok(!sb.log.some(l => l.count), "a robot (a browser run by a program) isn't counted");
  await ctx.close();
}

// ---------- signed-in editors see an Edit button on the site ----------
{
  const { ctx, p } = await open("animals/");
  ok(!(await p.locator("[data-editfab]").count()), "visitors don't see an Edit button");
  await ctx.close();
}
{
  const { ctx, p } = await open("animals/", { session: true, init: "localStorage.setItem('tt-editor-session', '{}')" });
  ok(await p.locator("[data-editfab]").isVisible(), "a signed-in editor gets an Edit button");
  await p.click("[data-editfab]"); await wait(p, 200);
  ok(await p.locator("#editmenu").isVisible() && (await p.locator('#editmenu a[href="/edit/#/animals"]').count()) === 1, "its menu links to this page's lists in the editor");
  await p.click("[data-pens]"); await wait(p, 400);
  ok((await p.locator("[data-edit] .pen, .pen").count()) > 0 || /Done editing/.test(await text(p, "[data-editfab]")), "Edit things on this page puts a pencil on each animal");
  await ctx.close();
}

// ---------- sections added from the edit page ----------
// The places on Behind the Scenes a section can go (below the top, below each section), as the build marked them.
const secKeys = [...fs.readFileSync(new URL("../_site/behind-the-scenes/index.html", import.meta.url), "utf8").matchAll(/data-sec="([^"]+)"/g)].map(m => m[1]);
const sectionRow = (id, more) => ({ id, page: "behind-the-scenes", spot: secKeys[1], eyebrow: null, heading: "Section " + id, body: null, photo_url: null, photo_frame: null, photo_alt: null,
  photo_side: "right", links: [], published: true, publish_at: null, sort: 100, created_at: new Date(Date.now() - 864e5).toISOString(), updated_at: "2026-12-10T00:00:00Z", ...more });
const withSections = () => {
  const sb = fakeSupabase();
  sb.D.page_sections.push(
    sectionRow("ps1", { eyebrow: "In the works", heading: "Getting the yard ready" + XSS, body: "We're building a sniff garden. " + XSS + "\n\n## What's next\nMore digging spots.",
      photo_url: "assets/photos/dog-tyce.jpg", photo_alt: "A dog sniffing", photo_side: "left",
      links: [{ label: "Day-out programs", url: "http://127.0.0.1:8795/sniffari/" }, { label: "A shelter", url: "https://example.org/shelter" }, { label: "Bad", url: "javascript:alert(1)" }] }),
    sectionRow("ps2", { heading: "Second in the same place", sort: 200 }),
    sectionRow("ps3", { heading: "Hidden section", published: false }),
    sectionRow("ps4", { heading: "Later section", publish_at: new Date(Date.now() + 2 * 864e5).toISOString() }),
    sectionRow("ps5", { spot: "s.behind-the-scenes.00000000", heading: "A place that's gone" }),
    sectionRow("ps6", { page: "about", heading: "For another page" }));
  return sb;
};
{
  ok(secKeys.length === 3, "Behind the Scenes has 3 places a section can go");
  const { ctx, p } = await open("behind-the-scenes/", { sb: withSections() });
  const order = await p.$$eval("[data-sec], section[data-ps]", els => els.map(e => e.dataset.ps || e.dataset.sec));
  ok(order.join() === [secKeys[0], secKeys[1], "ps1", "ps2", secKeys[2]].join(), "sections saved since the build show below the part they were added under, in order: " + order.join(", "));
  ok(!/Hidden section|Later section|A place that's gone|For another page/.test(await p.locator("main").innerText()), "hidden ones, ones waiting for their time, ones whose place is gone and other pages' don't show");
  const sec = p.locator('section[data-ps="ps1"]');
  ok((await sec.locator("h2").innerText()) === "Getting the yard ready" + XSS && (await sec.locator(".eyebrow").innerText()).toLowerCase() === "in the works", "its heading and small label, as plain text");
  ok((await sec.locator(".addsec-words p").count()) === 2 && (await sec.locator(".addsec-words h3").innerText()) === "What's next", "its words in paragraphs, with ## as a smaller heading");
  ok((await sec.locator("figure img").getAttribute("src")) === "/assets/photos/dog-tyce.jpg" && (await sec.locator("figure img").getAttribute("alt")) === "A dog sniffing", "its photo, with its description");
  const links = await sec.locator(".btns a").evaluateAll(as => as.map(a => [a.textContent.trim(), a.getAttribute("href"), a.target]));
  ok(links.length === 2 && links[0][1] === "http://127.0.0.1:8795/sniffari/" && links[0][2] === "" && links[1][1] === "https://example.org/shelter" && links[1][2] === "_blank",
    "its buttons: this site's own page in the same tab, elsewhere in a new one, and no javascript: link: " + JSON.stringify(links));
  const below = await p.evaluate(k => getComputedStyle(document.querySelector(`[data-sec="${k}"]`)).paddingTop, secKeys[2]);
  ok((await p.evaluate(() => getComputedStyle(document.querySelector('section[data-ps="ps1"]')).paddingTop)) === "0px" && below === "0px", "spaced like the page's own sections");
  await clean(p, "Behind the Scenes with sections");
  await ctx.close();
}
{
  const { ctx, p } = await newPage(browser, { sb: withSections(), phone: false });
  await p.goto(B + "behind-the-scenes/"); await wait(p, 900);
  const [pic, words] = await Promise.all(['section[data-ps="ps1"] figure', 'section[data-ps="ps1"] h2'].map(sel => p.locator(sel).boundingBox()));
  ok(pic && words && pic.x < words.x && Math.abs(pic.y - words.y) < 300, "on a computer, a photo picked for the left sits left of the words");
  await ctx.close();
}
{
  const { ctx, p } = await open("behind-the-scenes/", { sb: withSections(), session: true });
  await p.click("[data-editfab]"); await wait(p, 200);
  ok((await p.locator("#editmenu [data-secmode]").count()) === 1, "an editor's Edit menu offers Sections on this page");
  await p.click("[data-secmode]"); await wait(p, 400);
  const adds = await p.$$eval("a.secadd", as => as.map(a => a.getAttribute("href")));
  ok(adds.length === 3 && adds.every((h, i) => h === `/edit/#/sections/new?page=behind-the-scenes&spot=${encodeURIComponent(secKeys[i])}&back=%2Fbehind-the-scenes%2F`),
    "it puts “Add a section here” below the top and below each section, each opening the editor for that place");
  ok(await p.$eval('section[data-ps="ps2"]', el => el.nextElementSibling?.classList.contains("secadd-row")), "below the sections already added there, so a new one goes under them");
  ok((await p.locator('section[data-ps="ps1"] > a.ppfix').getAttribute("href")) === "/edit/#/sections/ps1?back=%2Fbehind-the-scenes%2F", "each added section gets a link to change it");
  ok((await text(p, "[data-editfab]")) === "✓ Done with sections", "the Edit button says Done");
  await p.click("[data-editfab]"); await wait(p, 200);
  ok(!(await p.locator(".secadd, section[data-ps] > .ppfix").count()) && (await text(p, "[data-editfab]")) === "✎ Edit", "Done takes them away");
  ok(!p.errs.length && !(await overflow(p)), "sections mode: no errors, and it fits a phone" + errors(p));
  await ctx.close();
}

// ---------- the menu ----------
{
  const { ctx, p } = await open("about/");
  await p.click(".menubtn"); await wait(p, 200);
  ok(await p.locator("#menu.open").isVisible() && (await p.getAttribute(".menubtn", "aria-expanded")) === "true", "the menu button opens the menu");
  await p.keyboard.press("Escape"); await wait(p, 200);
  ok(!(await p.locator("#menu.open").count()), "Escape closes it");
  await ctx.close();
}

await close();
process.exit(report("site"));
