// Drives the edit page (/edit/) in Chromium against the fake Supabase in fake-supabase.mjs: signing in and out, the
// start screen, lists and forms, photos, messages, wording, scheduling, fan art, recently deleted and visitors.
// Build the site first, with test data and the root as its base:
//   SITE_TEXT_FILE=tests/fixtures/no-wording.json PAGE_PHOTOS_FILE=tests/fixtures/none.json \
//     ARTICLES_FILE=tests/fixtures/none.json PAGE_SECTIONS_FILE=tests/fixtures/none.json SUPPORTERS_FILE=tests/fixtures/supporters.json SITE_BASE=/ node site/build.mjs
//   node tests/edit.test.mjs
// Prints PASS or FAIL for each check, and exits 1 if any failed.
import fs from "node:fs";
import { fakeSupabase, setup, newPage, ok, report, wait, overflow, pwned, errors, fixture, TODAY, XSS, SB } from "./fake-supabase.mjs";

const { B, browser, close } = await setup(8794);
const E = B + "edit/";
// a JPEG's width and height, from its header
function jpegSize(buf) {
  for (let i = 2; buf && i < buf.length - 9;) {
    if (buf[i] !== 0xff) return [];
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return [];
}
const toast = p => p.locator("#toast").innerText();
const h1 = p => p.locator("#app h1").first().innerText();
const writes = (sb, table, method) => sb.writes().filter(w => w.table === table && (!method || w.method === method));
async function signIn(p, password = "right-pass") {
  await p.goto(E); await wait(p, 300);
  await p.fill('#signin [name="email"]', "editor@example.com");
  await p.fill('#signin [name="password"]', password);
  await p.click("#signin button"); await wait(p, 700);
}

// ---------- signing in ----------
{
  const { ctx, p, sb } = await newPage(browser);
  await p.goto(E); await wait(p, 400);
  ok(await p.locator("#signin").isVisible() && (await h1(p)) === "Sign in to edit the site", "signed out, the edit page asks to sign in");
  ok(!(await p.locator("#signout").isVisible()), "no Sign out button before signing in");
  await p.click("#signin button"); await wait(p, 100);
  ok((await p.locator("#signin .formmsg").innerText()) === "Please enter your email and password.", "an empty sign-in asks for the email and password");
  await signIn(p, "wrong-pass");
  ok(/don't match/.test(await p.locator("#signin .formmsg").innerText()), "a wrong password says the email and password don't match");
  ok(await p.locator("#signin button").isEnabled() && (await p.locator("#signin button").innerText()) === "Sign in", "after a failed try, the button works again");
  await signIn(p);
  ok((await h1(p)) === "Hi! What needs updating?", "the right password opens the start screen");
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem("tt-editor-session")));
  ok(kept && kept.access && kept.refresh && kept.email === "editor@example.com", "the sign-in is kept on this device");
  ok(/Signed in as editor@example\.com/.test(await p.locator(".foot").innerText()), "the start screen says who's signed in");
  await p.reload(); await wait(p, 700);
  ok((await h1(p)) === "Hi! What needs updating?", "a reload stays signed in");
  ok(!(await overflow(p)) && !p.errs.length && !(await pwned(p)), "the start screen fits a phone, with no errors and nothing run from the data" + errors(p));
  await p.click("#signout"); await wait(p, 500);
  ok((await h1(p)) === "Sign in to edit the site" && sb.log.some(l => l.logout), "Sign out signs out on the server and goes back to the sign-in");
  ok((await p.evaluate(() => localStorage.getItem("tt-editor-session"))) === null, "signing out forgets the sign-in on this device");
  await ctx.close();
}

// ---------- an account that isn't on the editor list ----------
{
  const { ctx, p } = await newPage(browser, { sb: fakeSupabase({ editor: false }) });
  await signIn(p);
  ok((await h1(p)) === "Not on the editor list yet" && /editor@example\.com/.test(await p.locator("#app").innerText()), "an account that isn't an editor is told so, by email");
  await p.click('[data-act="signout"]'); await wait(p, 500);
  ok((await h1(p)) === "Sign in to edit the site", "and can sign out from there");
  await ctx.close();
}

// ---------- the start screen reminds a device that isn't getting notifications ----------
{
  const { ctx, p } = await newPage(browser);
  await signIn(p); await wait(p, 400);
  const nag = p.locator("#pushnag .pushnag");
  ok(await nag.isVisible() && /(isn't getting notifications|blocked)/.test(await nag.innerText()) && /new phone/.test(await nag.innerText()) && (await nag.locator('a[href="#/settings"]').count()) === 1,
    "on a device without notifications, the start screen says so (a new phone needs its own), with a link to Settings");
  await nag.locator('[data-act="push-nag-off"]').click(); await wait(p, 500);
  ok(!(await p.locator("#pushnag .pushnag").count()), "Not on this device hides it");
  await p.reload(); await wait(p, 900);
  ok((await h1(p)) === "Hi! What needs updating?" && !(await p.locator("#pushnag .pushnag").count()), "and it stays hidden on this device");
  await ctx.close();
}
{
  // a device that's already signed up (a stand-in push service): no reminder
  const init = `Object.defineProperty(Notification, "permission", { get: () => "granted" });
    const sub = { endpoint: "https://push.example.org/x", toJSON: () => ({ endpoint: "https://push.example.org/x", keys: { p256dh: "k", auth: "a" } }), unsubscribe: async () => true };
    navigator.serviceWorker.register = async () => ({ pushManager: { getSubscription: async () => sub, subscribe: async () => sub } });`;
  const { ctx, p } = await newPage(browser, { init });
  await signIn(p); await wait(p, 600);
  ok((await h1(p)) === "Hi! What needs updating?" && !(await p.locator("#pushnag .pushnag").count()), "a device that gets notifications has no reminder");
  await ctx.close();
}

// ---------- an old sign-in is refreshed; a revoked one asks to sign in again ----------
{
  const sb = fakeSupabase(), s = sb.session();
  const { ctx, p } = await newPage(browser, { sb, init: `localStorage.setItem("tt-editor-session", ${JSON.stringify(JSON.stringify({ ...s, exp: Date.now() - 1000 }))})` });
  await p.goto(E); await wait(p, 800);
  ok((await h1(p)) === "Hi! What needs updating?" && sb.log.some(l => l.auth === "refresh_token"), "an expired sign-in is renewed quietly, without asking for the password");
  await ctx.close();
}
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/animals/a1"); await wait(p, 700);
  sb.signOutEveryone();
  await p.fill('[name="note"]', "Changed"); await p.click(".savebar .btn"); await wait(p, 600);
  ok((await h1(p)) === "Sign in to edit the site", "a sign-in that's been ended elsewhere goes back to the sign-in");
  ok(!writes(sb, "animals").length, "and nothing was saved");
  await ctx.close();
}

// ---------- the start screen: what needs attention, and the tiles ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E); await wait(p, 800);
  const todo = (await p.locator(".todo").innerText()).replace(/\s+/g, " ");
  ok(/1 new message/.test(todo), "needs attention: the new message");
  ok(/1 new piece of fan art/.test(todo), "needs attention: fan art waiting for a look");
  ok(/Ghost: still available\?/.test(todo) && /Hidden from the site until re-checked/.test(todo), "needs attention: a dog not checked in 4 weeks, hidden until re-checked");
  ok(!/Rocket: still available/.test(todo), "a dog checked 3 days ago doesn't need checking");
  ok(/Crates for transport: new numbers\?/.test(todo) && !/Hay for the herds/.test(todo), "needs attention: a goal with old numbers (not one with new ones)");
  ok(/Sleepover Club: details still right\?/.test(todo) && /Foster Heroes/.test(todo) === false, "needs attention: a program not checked in 3 months");
  ok(/Bay Humane: details still right\?/.test(todo) && /Never checked/.test(todo), "needs attention: a foster program never checked");
  ok(/Low Cost Vet: still running\?/.test(todo) && !/Pet Pantry: still running/.test(todo), "needs attention: a help listing not checked in 6 months");
  const tiles = await p.$$eval(".tile", ts => Object.fromEntries(ts.map(t => [t.getAttribute("href"), t.innerText.replace(/\s+/g, " ").trim()])));
  ok(/1 new/.test(tiles["#/messages"]) && /15 animals/.test(tiles["#/animals"]) && /3 active goals/.test(tiles["#/goals"]), "tiles count what's in each: messages, animals, active goals " + [tiles["#/messages"], tiles["#/animals"], tiles["#/goals"]].join(" / "));
  ok(/1 waiting/.test(tiles["#/fanart"]) && /3 names/.test(tiles["#/supporters"]), "the fan art tile says what's waiting; supporters counts names");
  ok(/1 video sent for reactions/.test(todo) && /Reaction videos 1 new/.test(tiles["#/reactions"]), "needs attention: a video sent for a reaction, and its tile says so: " + tiles["#/reactions"]);
  ok(/12 views this week/.test(tiles["#/visitors"]), "the visitors tile has this week's views: " + tiles["#/visitors"]);
  ok(Object.keys(tiles).length >= 20, "a tile for every section and screen (" + Object.keys(tiles).length + ")");
  // one tap: still available
  await p.click('.todo [data-act="checked"][data-id="a7"]'); await wait(p, 700);
  ok(sb.D.animals.find(a => a.id === "a7").checked_on === TODAY && (await toast(p)).includes("checked today"), "Still available marks the dog checked today");
  ok(!/Ghost: still available/.test(await p.locator("#app").innerText()), "and it leaves the list");
  await p.click('.todo [data-act="checked"][data-t="help_resources"]'); await wait(p, 700);
  ok(sb.D.help_resources.find(r => r.id === "h3").checked_on === TODAY, "Still running marks the help listing checked today");
  ok(!(await pwned(p)) && !p.errs.length, "start screen: no errors" + errors(p));
  await ctx.close();
}

// ---------- a list: search, the escaped names, opening one ----------
{
  const { ctx, p } = await newPage(browser, { session: true });
  await p.goto(E + "#/animals"); await wait(p, 700);
  ok((await h1(p)) === "Animals" && (await p.locator(".rows li[data-s]").count()) === 15, "the animals list shows all 15, hidden ones too");
  ok((await p.locator(".rows").innerText()).includes("Shadow<img"), "a name with code in it shows as plain text");
  await p.fill("#find", "bisc"); await wait(p, 150);
  ok((await p.locator(".rows li[data-s]:visible").count()) === 1, "search narrows the list as you type");
  await p.fill("#find", "zzzz"); await wait(p, 150);
  ok(await p.locator(".none").isVisible(), "a search with no matches says so");
  await p.fill("#find", ""); await p.click('.rows a[href="#/animals/a8"]'); await wait(p, 600);
  ok((await h1(p)) === "Hidden Hank" && !(await p.locator('[name="published"]').isChecked()), "opening one shows its form, with Show on the site off for a hidden one");
  await p.goto(E + "#/animals/nope"); await wait(p, 600);
  ok((await h1(p)) === "Not found", "an address for something that isn't there says Not found");
  await p.goto(E + "#/nonsense"); await wait(p, 600);
  ok((await h1(p)) === "Hi! What needs updating?", "an unknown screen goes back to the start");
  ok(!(await pwned(p)) && !p.errs.length, "lists: no errors" + errors(p));
  await ctx.close();
}

// ---------- a form: changing, checking, adding, deleting ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/animals/a4"); await wait(p, 700);
  ok((await p.inputValue('[name="note"]')) === "Loves car rides", "the form is filled in from what's saved");
  ok(await p.locator('[data-f="adopted_on"]').isVisible() && !(await p.locator('[data-f="checked_on"]').isVisible()), "fields that only fit some animals show only then (adoption date for an adopted dog)");
  await p.check('[name="status"][value="looking"]'); await wait(p, 100);
  ok(await p.locator('[data-f="checked_on"]').isVisible() && !(await p.locator('[data-f="adopted_on"]').isVisible()), "switching to Still looking shows the checked date instead");
  ok((await p.inputValue('[name="checked_on"]')) === TODAY, "and fills it in with today");
  await p.check('[name="status"][value="adopted"]');
  await p.fill('[name="note"]', "Loves car rides and naps");
  await p.click(".savebar .btn"); await wait(p, 700);
  const patch = writes(sb, "animals", "PATCH")[0];
  ok(patch && patch.body.note === "Loves car rides and naps" && !("name" in patch.body), "Save sends only what changed: " + JSON.stringify(patch?.body));
  ok((await toast(p)) === "Saved ✓" && (await h1(p)) === "Animals", "then says Saved and goes back to the list");

  // a required field left empty
  await p.goto(E + "#/animals/new"); await wait(p, 600);
  ok((await h1(p)) === "Add animal" && (await p.locator('[name="published"]').isChecked()) && (await p.locator('[name="people_ok"]').isChecked()), "a new animal starts shown, with the OK box on");
  await p.click(".savebar .btn"); await wait(p, 200);
  ok((await p.locator(".eform .formmsg").innerText()) === "Please fix the highlighted fields." && !writes(sb, "animals", "POST").length, "a missing name stops the save, and says what to fix");
  await p.fill('[name="name"]', "Waffles");
  await p.fill('[name="listing_url"]', "someone@gmail.com");
  await p.click(".savebar .btn"); await wait(p, 200);
  ok(!writes(sb, "animals", "POST").length, "an email typed in a link box isn't saved as a link");
  await p.fill('[name="listing_url"]', "https://example.org/waffles");
  await p.click(".savebar .btn"); await wait(p, 700);
  const added = writes(sb, "animals", "POST")[0];
  ok(added && added.body.name === "Waffles" && added.body.status === "looking" && added.body.listing_url === "https://example.org/waffles", "Add saves the new animal: " + JSON.stringify(added?.body).slice(0, 160));
  ok((await toast(p)) === "Added ✓" && sb.D.animals.some(a => a.name === "Waffles"), "and says Added");
  ok(added && added.body.how_many === 1, "a new animal is 1 animal unless it says otherwise");

  // a bonded pair on one card
  await p.goto(E + "#/animals/a4"); await wait(p, 600);
  ok(await p.locator('[name="how_many"]').isVisible() && (await p.locator('[name="how_many"]').inputValue()) === "1", "each animal has a 'How many animals is this?' box, starting at 1");
  await p.fill('[name="how_many"]', "2"); await p.click(".savebar .btn"); await wait(p, 700);
  const pairPatch = writes(sb, "animals", "PATCH").at(-1);
  ok(pairPatch && pairPatch.body.how_many === 2, "it saves a pair as 2: " + JSON.stringify(pairPatch?.body));
  await p.goto(E + "#/animals/a4"); await wait(p, 600);
  await p.fill('[name="how_many"]', "99"); await p.click(".savebar .btn"); await wait(p, 700);
  ok(writes(sb, "animals", "PATCH").at(-1)?.body.how_many === 20, "and keeps it to 20 at most");

  // deleting, then bringing it back
  await p.goto(E + "#/animals/a2"); await wait(p, 600);
  await p.click('[data-act="delete"]'); await wait(p, 700);
  ok(/Delete “Pepper”\?/.test(p.dialogs.at(-1)) && /Recently deleted/.test(p.dialogs.at(-1)), "Delete asks first, and says it can be brought back");
  ok(!sb.D.animals.some(a => a.id === "a2") && (await toast(p)) === "Deleted", "then deletes it");
  await p.goto(E + "#/deleted"); await wait(p, 600);
  const item = p.locator(".msg.del", { hasText: "Pepper" });
  ok(await item.isVisible() && /animal/i.test(await item.innerText()), "it's in Recently deleted");
  await item.locator('[data-act="restore"]').click(); await wait(p, 700);
  ok(sb.D.animals.some(a => a.id === "a2") && (await toast(p)) === "Restored ✓", "Restore brings it back");
  ok(!(await pwned(p)) && !p.errs.length, "forms: no errors" + errors(p));
  await ctx.close();
}

// ---------- photos: shrunk, location removed, framed ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/animals/a3"); await wait(p, 600);
  await p.setInputFiles('[data-photo="photo_url"]', fixture("photo-with-location.jpg")); await wait(p, 1500);
  const up = sb.log.find(l => l.upload);
  ok(up && up.upload.startsWith("animals/") && up.jpeg && up.type === "image/jpeg", "a photo uploads as a JPEG to the animals folder: " + up?.upload);
  ok(up && !up.exif && !up.gps, "with the camera and location data removed");
  const dims = await p.evaluate(async () => { const i = document.querySelector(".pf-pic img"); await i.decode(); return [i.naturalWidth, i.naturalHeight]; });
  ok(dims[0] === 1600 && dims[1] === 1200, "and shrunk to 1600 across: " + dims.join("x"));
  const smallUp = sb.log.find(l => l.upload === up?.upload.replace(/\.jpg$/, ".sm.jpg"));
  ok(smallUp && smallUp.jpeg && !smallUp.gps && jpegSize(sb.files[smallUp.upload]).join("x") === "640x480", "with a small copy beside it for the cards, 480 on its short side: " + (smallUp ? jpegSize(sb.files[smallUp.upload]).join("x") : "none"));
  ok(await p.locator('[data-frame-btn="photo_url"]').isVisible() && await p.locator('[data-photo-remove="photo_url"]').isVisible(), "Move or zoom and Remove photo show once there's a photo");
  await p.click(".savebar .btn"); await wait(p, 700);
  const saved = writes(sb, "animals", "PATCH")[0];
  ok(saved && saved.body.photo_url.includes("/storage/v1/object/public/photos/animals/"), "saving keeps the photo's new address");
  await p.goto(E + "#/animals/a3"); await wait(p, 600);
  await p.setInputFiles('[data-photo="photo_url"]', fixture("not-a-photo.txt")); await wait(p, 500);
  ok(/isn't a photo/.test(await toast(p)), "a file that isn't a photo is turned away");
  await p.goto(E + "#/gameart/new"); await wait(p, 600);
  await p.setInputFiles('[data-photo="photo_url"]', fixture("see-through.png")); await wait(p, 1000);
  const png = sb.log.filter(l => l.upload).at(-1);
  ok(png && png.png && png.type === "image/png", "game art keeps its see-through background (stays a PNG)");
  ok(!p.errs.length, "photos: no errors" + errors(p));
  await ctx.close();
}

// ---------- the monthly link check: links that are gone show under Needs attention ----------
{
  const sb = fakeSupabase(), at = new Date().toISOString();
  sb.D.link_checks.push(
    { tbl: "help_resources", row_id: "h1", url: "https://example.org/gone", label: "Pet Pantry" + XSS, status: 404, error: null, checked_at: at, opens_fine: false },
    { tbl: "partners", row_id: "p1", url: "https://no-such-name.example/", label: "Harbor City Animal Shelter", status: null, error: "Couldn't resolve host name", checked_at: at, opens_fine: false },
    { tbl: "help_resources", row_id: "h3", url: "https://example.org/blocks-bots", label: "Low Cost Vet", status: 403, error: null, checked_at: at, opens_fine: false },
    { tbl: "events", row_id: "e1", url: "https://example.org/said-fine", label: "Said fine", status: 404, error: null, checked_at: at, opens_fine: true });
  const { ctx, p } = await newPage(browser, { sb, session: true });
  await p.goto(E); await wait(p, 900);
  const items = await p.$$eval(".todo li", lis => lis.map(li => li.innerText).filter(t => /a link isn't working/.test(t)));
  ok(items.length === 2 && /page not found/.test(items[0] + items[1]) && /doesn't exist any more/.test(items[0] + items[1]) && !/Low Cost Vet|Said fine/.test(items.join()),
    "links that are gone show under Needs attention (not ones a website just turned away, or ones marked fine): " + items.length);
  ok(items.some(t => /Pet Pantry<img/.test(t) && /example\.org/.test(t)) && !(await pwned(p)), "with the item's name as plain text, and the website it goes to");
  const pantry = p.locator('.todo li:has-text("Pet Pantry")');
  ok((await pantry.locator('a[href="#/help/h1"]').count()) === 1 && (await pantry.locator('a[href="https://example.org/gone"][target="_blank"]').count()) === 1, "Fix the link opens the listing, and Try it opens the link");
  await pantry.locator('[data-act="link-ok"]').click(); await wait(p, 700);
  const w = sb.writes().find(x => x.table === "link_checks");
  ok(w && w.method === "PATCH" && w.body.opens_fine === true && /tbl=eq\.help_resources/.test(w.query) && /row_id=eq\.h1/.test(w.query) && w.query.includes("url=eq." + encodeURIComponent("https://example.org/gone")), "It opens fine marks just that link: " + (w?.query || "none"));
  ok(!(await p.locator('.todo li:has-text("Pet Pantry")').count()) && /won't be flagged again/.test(await toast(p)), "and it's gone from the list");
  ok(!p.errs.length, "the link check list: no errors" + errors(p));
  await ctx.close();
}

// ---------- the daily photo check: unused photos go with their small copies, and missing small copies are made ----------
{
  const sb = fakeSupabase(), pic = fs.readFileSync(fixture("photo-with-location.jpg")), old = new Date(Date.now() - 5 * 864e5).toISOString();
  const put = (name, at = old) => { sb.files[name] = pic; sb.D.storage.push({ name, created_at: at }); };
  put("animals/used-old.jpg");                                   // shown on the site, from before small copies
  put("animals/used-paired.jpg"); put("animals/used-paired.sm.jpg"); // shown, with its small copy
  put("animals/gone.jpg"); put("animals/gone.sm.jpg");           // nothing uses it any more
  put("animals/just-added.jpg", new Date().toISOString());       // not saved yet, so it's left alone
  put("gameart/see-through.png");
  sb.D.animals.find(a => a.id === "a1").photo_url = SB + "/storage/v1/object/public/photos/animals/used-old.jpg";
  sb.D.animals.find(a => a.id === "a2").photo_url = SB + "/storage/v1/object/public/photos/animals/used-paired.jpg";
  sb.D.game_art.push({ id: "ga-x", photo_url: SB + "/storage/v1/object/public/photos/gameart/see-through.png" });
  const { ctx, p } = await newPage(browser, { sb, session: true });
  await p.goto(E); await wait(p, 2500);
  const deleted = sb.log.filter(l => l.photosDeleted).flatMap(l => l.photosDeleted).sort();
  ok(JSON.stringify(deleted) === JSON.stringify(["animals/gone.jpg", "animals/gone.sm.jpg"]), "a photo nothing uses goes, with its small copy; photos in use keep theirs: " + deleted.join(", "));
  const made = sb.log.filter(l => l.upload).map(l => l.upload).sort();
  ok(JSON.stringify(made) === JSON.stringify(["animals/just-added.sm.jpg", "animals/used-old.sm.jpg"]), "photos without a small copy get one (not one that's going, a PNG, or one that has one): " + made.join(", "));
  ok(jpegSize(sb.files["animals/used-old.sm.jpg"]).join("x") === "640x480", "the small copy is 480 on its short side: " + jpegSize(sb.files["animals/used-old.sm.jpg"]).join("x"));
  const again = sb.log.length;
  await p.goto(E + "#/animals"); await p.goto(E); await wait(p, 1500);
  ok(!sb.log.slice(again).some(l => l.upload || l.photosDeleted), "it runs once a day on a device");
  ok(!p.errs.length, "the daily photo check: no errors" + errors(p));
  await ctx.close();
}

// ---------- framing a photo: Move or zoom ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/animals/a1"); await wait(p, 700);
  await p.click('[data-frame-btn="photo_url"]'); await wait(p, 500);
  ok(await p.locator("dialog.framer[open]").isVisible(), "Move or zoom opens the framer");
  await p.click('.framer [data-zoom="1"]'); await p.click('.framer [data-zoom="1"]');
  await p.focus(".fr-stage"); await p.keyboard.press("ArrowRight"); await p.keyboard.press("ArrowDown");
  await p.click('.framer button[value="done"]'); await wait(p, 300);
  const fr = JSON.parse((await p.inputValue('[name="photo_frame"]')) || "null");
  ok(fr && fr.z > 1 && (fr.x !== 50 || fr.y !== 50), "zooming and moving it is kept: " + JSON.stringify(fr));
  await p.click(".savebar .btn"); await wait(p, 700);
  const saved = writes(sb, "animals", "PATCH")[0];
  ok(saved && saved.body.photo_frame && saved.body.photo_frame.z === fr.z && !("photo_url" in saved.body), "Save keeps the framing, and leaves the photo itself alone");
  await p.goto(E + "#/animals/a1"); await wait(p, 600);
  await p.click('[data-frame-btn="photo_url"]'); await wait(p, 400);
  await p.click('.framer [data-zoom="1"]'); await p.click('.framer button[value="cancel"]'); await wait(p, 300);
  ok(JSON.parse(await p.inputValue('[name="photo_frame"]')).z === fr.z, "Cancel leaves the framing as it was");
  ok(!p.errs.length, "framer: no errors" + errors(p));
  await ctx.close();
}

// ---------- adding a photo to a page, from the page itself ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(B + "supporters/"); await wait(p, 900);
  await p.click("[data-editfab]"); await p.click("[data-ppmode]"); await wait(p, 400);
  const adds = p.locator("a.ppadd");
  ok((await adds.count()) > 0, "Photos on this page puts an Add a photo here button at each spot (" + (await adds.count()) + ")");
  const href = await adds.first().getAttribute("href");
  ok(/\/edit\/#\/photos\/new\?page=supporters&spot=(before|after)%3Ab\.supporters\./.test(href) && /back=%2Fsupporters%2F/.test(href), "each one opens the editor for that spot, coming back to the page after");
  await adds.first().click(); await wait(p, 900);
  ok((await h1(p)) === "Add photo" && /Back to Supporters/.test(await p.locator(".back").innerText()), "the photo form knows the page it came from");
  await p.setInputFiles('[data-gallery-add="photos"]', fixture("photo-with-location.jpg")); await wait(p, 1500);
  ok((await p.locator(".gal-item").count()) === 1, "a photo goes into the photo list");
  await p.fill('.gal-item [name="g_alt"]', "Supporters at the beach");
  await p.click(".savebar .btn"); await wait(p, 1500);
  const add = writes(sb, "page_photos", "POST")[0];
  ok(add && add.body.page === "supporters" && /^(before|after):b\.supporters\./.test(add.body.spot) && add.body.photos?.[0]?.alt === "Supporters at the beach" && add.body.photos[0].w === 1600, "Add saves the photo to that spot, with its description and size: " + JSON.stringify(add?.body).slice(0, 200));
  ok(p.url().endsWith("/supporters/"), "and goes back to the page");
  await wait(p, 600);
  ok((await p.locator("figure[data-pp] img").count()) === 1, "where the new photo shows straight away");
  ok(!p.errs.length, "photos on a page: no errors" + errors(p));
  await ctx.close();
}

// ---------- adding a section to a page, from the page itself ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(B + "behind-the-scenes/"); await wait(p, 900);
  await p.click("[data-editfab]"); await p.click("[data-secmode]"); await wait(p, 400);
  const adds = p.locator("a.secadd");
  ok((await adds.count()) === 3, "Sections on this page puts an Add a section here button below the top and below each section");
  const spot = decodeURIComponent((await adds.nth(1).getAttribute("href")).match(/spot=([^&]+)/)[1]);
  await adds.nth(1).click(); await wait(p, 900);
  ok((await h1(p)) === "Add section" && /Back to Behind the Scenes/.test(await p.locator(".back").innerText()), "the section form knows the page it came from");
  ok((await p.inputValue("#f-page")) === "behind-the-scenes" && (await p.inputValue("#f-spot")) === spot && /Below the part starting “A series of coloring books/.test(await p.locator("#f-spot option:checked").innerText()),
    "the page and the place are picked already, the place described in words");
  await p.click(".savebar .btn"); await wait(p, 400);
  ok(!writes(sb, "page_sections", "POST").length && await p.locator('.field[data-f="heading"].bad').isVisible(), "it needs a heading");
  await p.fill("#f-eyebrow", "In the works");
  await p.fill("#f-heading", "Getting the yard ready for at-home Sniffaris");
  await p.fill("#f-body", "We're setting up a sniff garden.\n\n## What's next\nMore digging spots.");
  await p.click('[data-row-add="links"]');
  await p.fill('[name="r_links_label"]', "Day-out programs");
  await p.fill('[name="r_links_url"]', "javascript:alert(1)");
  await p.click(".savebar .btn"); await wait(p, 400);
  ok(!writes(sb, "page_sections", "POST").length && /link starting with https/.test(await p.locator('.field[data-f="links"] .err').innerText()), "a button needs a real link");
  await p.fill('[name="r_links_url"]', "example.org/day-outs");
  await p.setInputFiles('[data-photo="photo_url"]', fixture("small.jpg")); await wait(p, 1500);
  ok(await p.locator('.field[data-f="photo_alt"]').isVisible() && await p.locator('.field[data-f="photo_side"]').isVisible(), "with a photo, it asks what's in it and which side it goes on");
  await p.click(".savebar .btn"); await wait(p, 400);
  ok(!writes(sb, "page_sections", "POST").length && await p.locator('.field[data-f="photo_alt"].bad').isVisible(), "a photo needs a description");
  await p.fill("#f-photo_alt", "A dog sniffing a digging box");
  await p.click('[name="photo_side"][value="left"]');
  await p.click(".savebar .btn"); await wait(p, 1500);
  const add = writes(sb, "page_sections", "POST")[0]?.body || {};
  ok(add.page === "behind-the-scenes" && add.spot === spot && add.heading === "Getting the yard ready for at-home Sniffaris" && add.eyebrow === "In the works" && /## What's next/.test(add.body)
    && add.links?.[0]?.url === "https://example.org/day-outs" && add.photo_side === "left" && /^https:\/\//.test(add.photo_url || "") && add.photo_alt === "A dog sniffing a digging box" && add.published === true,
    "Add saves the section to that place: " + JSON.stringify(add).slice(0, 260));
  ok(p.url().endsWith("/behind-the-scenes/"), "and goes back to the page");
  await wait(p, 700);
  const order = await p.$$eval("[data-sec], section[data-ps]", els => els.map(e => (e.dataset.ps ? "new" : e.dataset.sec)));
  ok(order.indexOf("new") === order.indexOf(spot) + 1 && (await p.locator("section[data-ps] h2").innerText()) === "Getting the yard ready for at-home Sniffaris", "where the new section shows straight away, below that part");
  ok(!p.errs.length, "sections on a page: no errors" + errors(p));
  await ctx.close();
}

// ---------- the Sections screen, a place that's gone, and Recently deleted ----------
{
  const sb = fakeSupabase(), now = new Date().toISOString();
  sb.D.page_sections.push({ id: "ps9", page: "behind-the-scenes", spot: "s.behind-the-scenes.00000000", eyebrow: null, heading: "Lost place" + XSS, body: null, photo_url: null, photo_frame: null, photo_alt: null,
    photo_side: "right", links: [], published: true, publish_at: null, sort: 100, created_at: now, updated_at: now });
  sb.D.content_history.push({ id: 9, at: now, tx: 109, tbl: "page_sections", op: "delete", row_key: "ps8", data: { id: "ps8", page: "about", spot: "s.about.00000000", heading: "An old section", links: [], published: true, sort: 100 }, by_email: "editor@example.com", restored_at: null });
  const { ctx, p } = await newPage(browser, { sb, session: true });
  await p.goto(E); await wait(p, 800);
  ok(/1 section/.test(await p.locator('.tile[href="#/sections"]').innerText()), "the Sections tile counts them");
  ok(/“Lost place<img[^”]*” needs a new place/.test(await p.locator(".todo").innerText()), "needs attention: a section whose place on the page was rewritten");
  await p.goto(E + "#/sections"); await wait(p, 700);
  ok((await p.locator('.pagepick a[href="/behind-the-scenes/?edit=sections"]').count()) === 1 && (await p.locator('.lhead a[href="#/sections/new"]').count()) === 1, "the screen opens a page with its Add buttons showing, or adds one here");
  ok(/Needs a new place/i.test(await p.locator("ul.rows").innerText()), "the list flags the one that needs a new place");
  await p.goto(E + "#/sections/ps9"); await wait(p, 700);
  ok(/isn't on the page any more/.test(await p.locator("#f-spot option:checked").innerText()), "its form asks for a new place");
  await p.selectOption("#f-page", "about"); await wait(p, 200);
  const opts = await p.$$eval("#f-spot option", os => os.map(o => o.textContent));
  ok(opts.length === 3 && opts[1] === "Just below the top of the page" && /the end of the page/.test(opts[2]), "picking another page lists that page's places: " + opts.join(" | "));
  await p.goto(E + "#/deleted"); await wait(p, 700);
  ok(/Section on a page/i.test(await p.locator("#app").innerText()) && /An old section/.test(await p.locator("#app").innerText()), "a deleted section shows in Recently deleted");
  ok(!(await pwned(p)) && !p.errs.length, "Sections screen: no errors" + errors(p));
  await ctx.close();
}

// ---------- shelter goals: the lines and their numbers ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/goals/g1"); await wait(p, 700);
  ok((await p.locator(".bar-row").count()) === 2, "a goal's form shows its lines");
  await p.locator('.bar-row [name="bar_current"]').first().fill("40");
  await p.click("[data-bar-add]");
  await p.locator('.bar-row [name="bar_label"]').last().fill("Grain");
  await p.locator('.bar-row [name="bar_target"]').last().fill("12");
  await p.click(".savebar .btn"); await wait(p, 900);
  const g = writes(sb, "goals", "PATCH")[0];
  ok(g && g.body.figures_updated_at === TODAY, "new numbers update the goal's date");
  ok(writes(sb, "goal_bars", "PATCH").some(w => w.body.current === 40) && writes(sb, "goal_bars", "POST").some(w => w.body.label === "Grain" && w.body.goal_id === "g1"), "the changed line is saved and the new line added to the goal");
  ok(!p.errs.length, "goals: no errors" + errors(p));
  await ctx.close();
}

// ---------- photos sent for the games: look, download, delete, but never publish ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E); await wait(p, 800);
  ok(/1 photo sent for the games/.test(await p.locator(".todo").innerText()), "needs attention: a photo sent for the games");
  await p.goto(E + "#/pairs"); await wait(p, 900);
  const waiting = p.locator(".fa-wait li");
  ok((await waiting.count()) === 1 && /The Whale Eye<img/.test(await waiting.innerText()), "Matching shows the photo waiting, its pair's name as plain text");
  ok(((await p.locator(".fa-wait img").getAttribute("src")) || "").startsWith("blob:"), "its thumbnail loads privately");
  ok((await p.locator('.lhead a[href="#/pairs/new"]').count()) === 1, "pairs can still be added");
  await p.click('[data-filter="wanted"]'); await wait(p, 200);
  ok((await p.locator(".rows li[data-s]:visible").count()) === 2, "Asking for photos shows the pairs listed on Send a Photo");
  await p.click('[data-filter="all"]');
  await p.goto(E + "#/gamephoto/gp1"); await wait(p, 900);
  ok(/For The Whale Eye<img/.test(await h1(p)) && ((await p.locator(".fa-big img").getAttribute("src")) || "").startsWith("blob:"), "a sent photo opens, loaded privately");
  const det = await p.locator(".mdet").innerText();
  ok(/thunder <img/.test(det) && /robin@example\.com/.test(det), "with their note (as plain text) and email");
  ok(/Credit them as\s*Robin<img/.test(det) && /Photo by box/.test(await p.locator(".note").innerText()), "and the name they'd like to be credited as, with how to credit them");
  const dl = p.locator("a[download]");
  ok((await dl.count()) === 1 && ((await dl.getAttribute("href")) || "").startsWith("blob:"), "Download the photo saves the private copy");
  ok(!/approve|publish|show it/i.test(await p.locator("#app").innerText()) && !(await p.locator("#app form, #app [type=submit]").count()), "there is no way to approve or publish it from here");
  ok((await p.locator('a[href="#/pairs/mp1"]').count()) === 1, "Open the pair goes to the pair it's for");
  await p.locator('[data-act="gp-delete"]').scrollIntoViewIfNeeded(); await wait(p, 600);
  await p.click('[data-act="gp-delete"]'); await wait(p, 800);
  ok(/Delete this photo\?/.test(p.dialogs.at(-1)) && !sb.D.game_photo_submissions.length && sb.log.some(l => l.bucket === "game-photo-inbox" && l.inboxDeleted?.includes("g1.jpg")), "Delete asks, then removes the photo and their email for good");
  ok(!sb.writes().some(w => w.table !== "game_photo_submissions") && !sb.log.some(l => l.upload), "nothing was copied to the site or to a pair");
  await p.goto(E + "#/gamephoto/gp1"); await wait(p, 700);
  ok((await h1(p)) === "Not found", "a deleted one is gone");
  await p.goto(E + "#/pairs/mp3"); await wait(p, 700);
  await p.click('label.switch:has([name="wanted"])'); await wait(p, 100);
  ok(await p.locator('[name="wanted"]').isChecked(), "the Ask for photos of this switch turns on");
  await p.click(".savebar .btn"); await wait(p, 700);
  ok(writes(sb, "match_pairs", "PATCH").some(w => w.body.wanted === true), "Ask for photos of this saves");
  await p.goto(E + "#/pairs/mp4"); await wait(p, 700);
  ok((await p.inputValue('[name="photo_credit"]')).startsWith("Jamie<img"), "a pair's Photo by box shows its credit");
  await p.fill('[name="photo_credit"]', "Robin"); await p.click(".savebar .btn"); await wait(p, 700);
  ok(writes(sb, "match_pairs", "PATCH").some(w => w.body.photo_credit === "Robin"), "Photo by saves");
  ok(!(await pwned(p)) && !p.errs.length, "game photos: no errors" + errors(p));
  await ctx.close();
}

// ---------- the order arrows ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/supporters"); await wait(p, 700);
  ok((await p.locator(".rows li.movable").count()) === 3, "lists in the site's order have ↑ ↓ arrows");
  await p.locator('.rows [data-move="1"]').first().click(); await wait(p, 700);
  ok(writes(sb, "supporters", "PATCH").length >= 2 && (await toast(p)) === "Moved ✓", "an arrow renumbers the order and saves it");
  await ctx.close();
}

// ---------- messages ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/messages"); await wait(p, 700);
  const msg = p.locator(".msg").first();
  ok((await p.locator(".msg").count()) === 1 && /Pat<img/.test(await msg.innerText()), "New shows the new message, its name as plain text");
  ok(/Line one\nLine two/.test(await msg.locator(".mbody").innerText()), "line breaks in a message are kept");
  ok(/Interested in/.test(await msg.innerText()) && /Adoption features/.test(await msg.innerText()), "the partner form's choices are shown in words");
  ok((await msg.locator('a[href^="mailto:pat@example.com"]').count()) === 1, "Reply by email opens an email to them");
  await msg.locator('[data-act="msg-done"]').click(); await wait(p, 700);
  ok(sb.D.messages.find(m => m.id === "m1").handled === true && /No new messages/.test(await p.locator("#app").innerText()), "Mark done moves it out of New");
  await p.goto(E + "#/messages/done"); await wait(p, 600);
  ok((await p.locator(".msg").count()) === 2, "Done shows the handled ones");
  await p.locator('.msg [data-act="msg-delete"]').first().click(); await wait(p, 700);
  ok(/Delete this message\?/.test(p.dialogs.at(-1)) && sb.D.messages.length === 1, "Delete asks, then deletes the message");
  ok(!(await pwned(p)) && !p.errs.length, "messages: no errors" + errors(p));
  await ctx.close();
}

// ---------- reaction videos: links sent through the Send a Video page ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/reactions"); await wait(p, 700);
  const v = p.locator(".msg").first();
  ok((await p.locator(".msg").count()) === 1 && /Sam<img/.test(await v.locator("h2").innerText()), "New shows the new video, the credit they asked for as plain text");
  const txt = await v.innerText();
  ok(/My cousin<img/.test(txt) && /good part is at 0:45 <img/.test(txt) && /sam@example\.com/.test(txt), "with who made it, their note and their email, as plain text");
  ok((await v.locator('a[href="https://example.org/watch?v=snow"][target="_blank"]').count()) === 2 && /Watch it/.test(txt), "Watch it opens the video in a new tab");
  ok((await v.locator('a[href^="mailto:sam@example.com"]').count()) === 1, "Ask them a question opens an email to them");
  ok(!/approve|publish|show it/i.test(await p.locator("#app").innerText()), "there is no way to put it on the site from here");
  await v.locator('[data-act="vid-done"]').click(); await wait(p, 700);
  const done = sb.D.video_submissions.find(x => x.id === "vs1");
  ok(done.handled === true && Date.now() - new Date(done.handled_at) < 60e3 && /No new videos/.test(await p.locator("#app").innerText()), "Mark done moves it out of New, noting when");
  const w = sb.writes().filter(x => x.table === "video_submissions" && x.method === "PATCH");
  ok(w.length === 1 && Object.keys(w[0].body).sort().join() === "handled,handled_at", "and changes only whether it's done, and when");
  await p.goto(E + "#/reactions/done"); await wait(p, 600);
  ok((await p.locator(".msg").count()) === 2 && /No name given/.test(await p.locator(".msg").nth(1).innerText()), "Done shows the handled ones");
  ok(!(await p.locator('#app a[href^="javascript:"]').count()) && /javascript:alert/.test(await p.locator(".msg").nth(1).innerText()), "a link that isn't http(s) shows as text, never as a link");
  await p.locator('.msg [data-act="vid-undo"]').first().click(); await wait(p, 700);
  ok(sb.D.video_submissions.find(x => x.id === "vs1").handled === false && sb.D.video_submissions.find(x => x.id === "vs1").handled_at === null, "Move back to new undoes it");
  await p.goto(E + "#/reactions/all"); await wait(p, 600);
  await p.locator('.msg [data-act="vid-delete"]').first().click(); await wait(p, 700);
  ok(/Delete this video for good\?/.test(p.dialogs.at(-1)) && sb.D.video_submissions.length === 1, "Delete asks, then deletes it");
  ok(!(await pwned(p)) && !p.errs.length, "reaction videos: no errors" + errors(p));
  await ctx.close();
}

// ---------- wording ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/text"); await wait(p, 700);
  ok((await h1(p)) === "Wording" && (await p.locator(".warea li").count()) >= 15, "Wording lists the pages to change");
  ok(await p.locator(".worphans").isVisible() && /Hello <img/.test(await p.locator(".worphans").innerText()), "saved wording that's no longer used is listed, as plain text");
  await p.fill("#wfind", "Hampton Roads"); await wait(p, 600);
  ok((await p.locator("#wresults .witem").count()) > 0, "search finds wording anywhere on the site");
  await p.locator(".warea a").first().click(); await wait(p, 600);
  const first = p.locator(".witem").first(), key = await first.getAttribute("data-key");
  await first.locator("textarea").fill("New words for the test");
  ok(await p.locator(".wsave").isVisible() && (await p.locator(".wsave button").innerText()) === "Save 1 change", "a change shows a Save 1 change button");
  await p.click(".wsave button"); await wait(p, 700);
  const w = sb.writes().find(x => x.table === "site_text");
  ok(w && /on_conflict=key/.test(w.query) && w.body[0].key === key && w.body[0].body === "New words for the test", "saving sends the changed wording by its key");
  ok(/Saved/.test(await toast(p)), "and says it's on the site now");
  await p.goto(E + "#/text"); await wait(p, 600);
  await p.click('.worphans [data-act="w-clear"]'); await wait(p, 700);
  ok(sb.D.site_text.find(r => r.key === "p.about.lede").body === "", "Clear empties saved wording that's no longer used");
  ok(!(await pwned(p)) && !p.errs.length, "wording: no errors" + errors(p));
  await ctx.close();
}

// ---------- scheduled ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/scheduled"); await wait(p, 800);
  ok(/A post for later/.test(await p.locator(".sched").innerText()), "Scheduled lists what's set to go live");
  await p.click('.sched [data-act="live-now"]'); await wait(p, 700);
  ok(sb.D.articles.find(a => a.id === "sq2").publish_at === null, "Put it on now clears its time, so it shows now");
  await p.goto(E + "#/squawk/new?plan=1"); await wait(p, 700);
  ok((await h1(p)) === "Plan post" && await p.locator('[name="publish_at_how"][value="at"]').isChecked(), "Plan a post starts with a time to go live");
  ok(!p.errs.length, "scheduled: no errors" + errors(p));
  await ctx.close();
}

// ---------- fan art: approving and declining ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/fanart"); await wait(p, 900);
  ok(/Jo<img/.test(await p.locator("#app").innerText()), "the fan art list shows art waiting, the name as plain text");
  await p.goto(E + "#/fanart-review/fs1"); await wait(p, 900);
  ok(/My drawing<img/.test(await h1(p)) && (await p.locator(".fa-big img").getAttribute("src")).startsWith("blob:"), "the review shows their art, loaded privately");
  ok((await p.inputValue('#fa-review [name="credit"]')) === "Jo" + '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>', "the credit is filled in as they asked");
  await p.click('#fa-review [type="submit"]'); await wait(p, 300);
  ok(/fix the highlighted/.test(await p.locator("#fa-review .formmsg").innerText()), "approving needs a description of the art first");
  await p.fill('#fa-review [name="photo_alt"]', "A dog drawn in marker");
  await p.fill('#fa-review [name="credit"]', "Jo");
  await p.click('#fa-review [type="submit"]'); await wait(p, 1500);
  const added = writes(sb, "fanart", "POST")[0];
  ok(added && added.body.published === true && added.body.credit === "Jo" && added.body.photo_url.includes("/photos/fanart/"), "Approve puts it on the Fan Art page, with a fresh public copy");
  ok(sb.log.some(l => l.inboxDeleted?.includes("f1.jpg")) && !sb.D.fanart_submissions.length, "and clears the private copy and their email");
  await ctx.close();
}
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/fanart-review/fs1"); await wait(p, 900);
  await p.click('#fa-review [data-act="decline"]'); await wait(p, 900);
  ok(/Decline this art\?/.test(p.dialogs.at(-1)) && !sb.D.fanart_submissions.length && !writes(sb, "fanart", "POST").length, "Decline asks, then deletes it without showing it");
  await ctx.close();
}

// ---------- A Place for the Lost: memorials and comments wait for approval ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E); await wait(p, 800);
  const todo = (await p.locator(".todo").innerText()).replace(/\s+/g, " ");
  const tiles = await p.$$eval(".tile", ts => Object.fromEntries(ts.map(t => [t.getAttribute("href"), t.innerText.replace(/\s+/g, " ").trim()])));
  ok(/1 memorial waiting for you/.test(todo) && /1 memorial comment waiting for you/.test(todo), "needs attention: a memorial and a comment waiting (not the ones on hold)");
  ok(/1 waiting/.test(tiles["#/memorials"]) && /1 waiting/.test(tiles["#/lostwords"]) && /2 of 3 showing/.test(tiles["#/lostlinks"]), "the tiles say what's waiting: " + [tiles["#/memorials"], tiles["#/lostwords"], tiles["#/lostlinks"]].join(" / "));
  await p.goto(E + "#/memorials"); await wait(p, 900);
  const app = await p.locator("#app").innerText();
  ok(/Rusty<img/.test(app) && /On hold/.test(app) && /Bean/.test(app), "the memorial list shows what's waiting and what's on hold, names as plain text");
  ok((await p.locator(".fa-wait img[data-bucket='memorial-inbox']").first().getAttribute("src") || "").startsWith("blob:"), "with the photos they sent, loaded privately");
  await p.goto(E + "#/memorial-review/ms1"); await wait(p, 900);
  ok(/Rusty<img/.test(await h1(p)) && (await p.locator(".fa-big img").getAttribute("src")).startsWith("blob:") && /rusty@example\.com/.test(await p.locator("#app").innerText()), "the review shows their photo, privately, and the email they gave");
  ok((await p.locator('#app a[href^="mailto:rusty@example.com"]').count()) === 1, "with a way to ask them a question");
  await p.click('#mem-review [type="submit"]'); await wait(p, 300);
  ok(/fix the highlighted/.test(await p.locator("#mem-review .formmsg").innerText()) && !writes(sb, "memorials", "POST").length, "approving needs a description of the photo first");
  await p.fill('#mem-review [name="photo_alt"]', "Rusty on the beach");
  await p.fill('#mem-review [name="name"]', "Rusty");
  await p.click('#mem-review [type="submit"]'); await wait(p, 1500);
  const added = writes(sb, "memorials", "POST")[0]?.body || {};
  ok(added.name === "Rusty" && added.ours === false && added.published === true && added.photo_alt === "Rusty on the beach" && /He loved the beach/.test(added.story) && added.photo_url?.includes("/photos/memorials/") && !("email" in added),
    "Approve puts it on the wall as she tidied it, with a fresh public copy of the photo, and never the email");
  ok(sb.log.some(l => l.inboxDeleted?.includes("ms1.jpg") && l.bucket === "memorial-inbox") && !sb.D.memorial_submissions.some(x => x.id === "ms1"), "and clears the private photo, the submission and their email");
  ok(!(await pwned(p)) && !p.errs.length, "memorial review: no errors" + errors(p));
  await ctx.close();
}
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/memorial-review/ms2"); await wait(p, 900);
  ok(/chose to stay anonymous/.test(await p.locator("#app").innerText()) && !(await p.locator('#app a[href^="mailto:"]').count()), "an anonymous one says so, with no way to email them");
  await p.click('#mem-review [data-mem="hold"]'); await wait(p, 700);
  const w = writes(sb, "memorial_submissions", "PATCH");
  ok(w.length === 1 && JSON.stringify(w[0].body) === '{"held":false}' && /off hold/.test(await toast(p)), "Take it off hold changes only that");
  await p.goto(E + "#/memorial-review/ms1"); await wait(p, 900);
  await p.click('#mem-review [data-mem="hold"]'); await wait(p, 700);
  ok(JSON.stringify(writes(sb, "memorial_submissions", "PATCH")[1]?.body) === '{"held":true}' && sb.D.memorial_submissions.find(x => x.id === "ms1").held, "Hold for now keeps it, on hold");
  await p.goto(E + "#/memorial-review/ms1"); await wait(p, 900);
  const before = sb.writes().length;
  await p.click('#mem-review [data-mem="reject"]'); await wait(p, 900);
  ok(/Reject this memorial\?/.test(p.dialogs.at(-1)) && /Nothing is sent to them/.test(p.dialogs.at(-1)), "Reject asks first, and says nothing is sent to them");
  ok(!sb.D.memorial_submissions.some(x => x.id === "ms1") && sb.log.some(l => l.inboxDeleted?.includes("ms1.jpg")) && !writes(sb, "memorials", "POST").length, "then deletes it and its photo without showing it");
  ok(!sb.writes().slice(before).some(w => w.method === "POST" || w.method === "PATCH"), "and sends nothing to anyone: it only deletes");
  await ctx.close();
}
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/lostwords"); await wait(p, 800);
  const items = await p.locator(".msg").allInnerTexts();
  ok(items.length === 1 && /For Old Blue<img/.test(items[0]) && /Waiting for a look/.test(items[0]) && /didn't give a name/.test(items[0]), "New shows the new comment, which animal it's for, as plain text");
  await p.locator('.msg [data-act="lw-ok"]').click(); await wait(p, 700);
  const w = writes(sb, "memorial_comments", "PATCH")[0]?.body || {};
  ok(w.approved === true && w.held === false && Date.now() - new Date(w.approved_at) < 60e3 && Object.keys(w).sort().join() === "approved,approved_at,held" && /No new comments/.test(await p.locator("#app").innerText()),
    "Approve puts it on the page, and changes nothing else");
  await p.goto(E + "#/lostwords/held"); await wait(p, 600);
  ok((await p.locator(".msg").count()) === 1 && /On hold for now/.test(await p.locator(".msg").innerText()), "On hold shows the held one");
  await p.locator('.msg [data-act="lw-unhold"]').click(); await wait(p, 700);
  ok(sb.D.memorial_comments.find(c => c.id === "mc3").held === false, "Take off hold moves it back to new");
  await p.goto(E + "#/lostwords"); await wait(p, 600);
  await p.locator('.msg [data-act="lw-reject"]').click(); await wait(p, 700);
  ok(/Reject this comment\?/.test(p.dialogs.at(-1)) && /Nothing is sent/.test(p.dialogs.at(-1)) && !sb.D.memorial_comments.some(c => c.id === "mc3"), "Reject asks, then deletes it");
  await p.goto(E + "#/lostwords/shown"); await wait(p, 600);
  ok((await p.locator(".msg").count()) === 3, "On the page shows the approved ones");
  await p.locator('.msg [data-act="lw-remove"]').first().click(); await wait(p, 700);
  ok(/Take this comment off the page\?/.test(p.dialogs.at(-1)) && sb.D.memorial_comments.length === 2, "Take it off the page asks, then deletes it");
  ok(!(await pwned(p)) && !p.errs.length, "memorial comments: no errors" + errors(p));
  await ctx.close();
}
{
  const { ctx, p } = await newPage(browser, { session: true });
  await p.goto(E + "#/lostlinks/new"); await wait(p, 700);
  ok(await p.locator('.field[data-f="phone"]').isVisible() && await p.locator('.field[data-f="photo_url"]').isHidden(), "a grief link has a phone number, and no cover");
  await p.locator('[name="kind"][value="book"]').check({ force: true }); await wait(p, 300);
  ok(await p.locator('.field[data-f="phone"]').isHidden() && await p.locator('.field[data-f="photo_url"]').isVisible(), "a book has a cover, and no phone number");
  await p.goto(E + "#/memorials/new"); await wait(p, 700);
  ok(await p.locator('[name="ours"]').isChecked() && await p.locator('.field[data-f="photo_alt"]').isVisible(), "a memorial added here is one of ours to start with");
  await ctx.close();
}

// ---------- recently deleted ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/deleted"); await wait(p, 700);
  const txt = await p.locator("#app").innerText();
  ok(/Old hay goal/.test(txt) && /with its line/.test(txt), "a deleted goal shows with its line, as one item");
  ok(/Lee<img/.test(txt) && !/Biscuit/.test(txt), "a deleted message shows (as plain text); changes that weren't deletes don't");
  await p.locator(".msg", { hasText: "Old hay goal" }).locator('[data-act="restore"]').click(); await wait(p, 700);
  ok(sb.D.goals.some(g => g.id === "g9") && sb.D.goal_bars.some(b => b.id === "b9"), "Restore brings back the goal and its line together");
  await p.locator(".msg", { hasText: "Lee" }).locator('[data-act="forget"]').click(); await wait(p, 700);
  ok(sb.writes().some(w => w.table === "content_history" && w.method === "DELETE" && /row_key=in\.\(m9\)/.test(w.query)), "Remove for good deletes it from the history");
  ok(!(await pwned(p)) && !p.errs.length, "recently deleted: no errors" + errors(p));
  await ctx.close();
}

// ---------- visitors ----------
{
  const { ctx, p, sb } = await newPage(browser, { session: true });
  await p.goto(E + "#/visitors"); await wait(p, 800);
  const stats = (await p.locator(".vstats").innerText()).replace(/\s+/g, " ");
  ok(/12 page views/.test(stats) && /8 visits/.test(stats), "the last 7 days: 12 page views, 8 visits: " + stats);
  const src = await p.locator(".vlist").last().innerText();
  ok(/Meta AI\s*3/.test(src) && /TikTok\s*3/.test(src) && /Direct/.test(src), "sources are named, and the same source under two names is added together");
  ok((await p.locator(".vlist").nth(1).innerText()).includes("/stories/<b>x</b>"), "addresses that weren't found show as plain text");
  ok((await p.locator(".vchart span").count()) === 7, "a bar for each of the 7 days");
  await p.click('a[href="#/visitors/365"]'); await wait(p, 700);
  ok(/19 page views/.test((await p.locator(".vstats").innerText()).replace(/\s+/g, " ")), "12 months includes older views");
  await p.click('[data-act="clear-counts"]'); await wait(p, 700);
  ok(/Clear all the visitor counts/.test(p.dialogs.at(-1)) && sb.log.some(l => l.cleared) && /^0 page views/.test((await p.locator(".vstats").innerText()).replace(/\s+/g, " ")), "Start the counts fresh clears them, after asking");
  ok(!(await pwned(p)) && !p.errs.length, "visitors: no errors" + errors(p));
  await ctx.close();
}

// ---------- settings ----------
{
  const { ctx, p } = await newPage(browser, { session: true });
  await p.goto(E + "#/settings"); await wait(p, 700);
  ok((await h1(p)) === "Settings" && /editor@example\.com/.test(await p.locator("#app").innerText()), "Settings shows the account");
  await p.click('[data-act="nocount"]'); await wait(p, 400);
  ok((await p.evaluate(() => localStorage.getItem("tt-no-count"))) === "1" && /Count it again/.test(await p.locator('[data-act="nocount"]').innerText()), "this device can be left out of the visitor counts");
  ok(!p.errs.length, "settings: no errors" + errors(p));
  await ctx.close();
}

// ---------- every section's list and new form open cleanly, on a phone and a computer ----------
for (const phone of [true, false]) {
  const { ctx, p } = await newPage(browser, { session: true, phone });
  await p.goto(E); await wait(p, 700);
  const keys = await p.$$eval(".tile", ts => ts.map(t => t.getAttribute("href").slice(2)));
  const bad = [];
  for (const k of keys) {
    await p.goto(E + "#/" + k); await wait(p, 500);
    if (p.errs.length || await overflow(p)) bad.push(k + (p.errs.length ? " " + p.errs.join(" | ") : " (too wide)"));
    p.errs.length = 0;
    if (await p.locator(`.lhead a[href="#/${k}/new"]`).count()) { // its + Add button
      await p.goto(E + `#/${k}/new`); await wait(p, 500);
      if (p.errs.length || await overflow(p) || !(await p.locator(".eform").count())) bad.push(k + "/new" + (p.errs.length ? " " + p.errs.join(" | ") : ""));
      p.errs.length = 0;
    }
  }
  ok(keys.length >= 20 && !bad.length, `every screen opens with no errors and fits the ${phone ? "phone" : "computer"} (${keys.length} screens)` + (bad.length ? ": " + bad.join(", ") : ""));
  ok(!(await pwned(p)), "nothing from the data ran as code on any screen");
  await ctx.close();
}

await close();
process.exit(report("edit page"));
