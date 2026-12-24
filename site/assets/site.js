/* TheTerr0rTw!ns site script.
   - Menu, forms (to the write-only submit_message function) and the hanging photo wall.
   - Live content (goals, animals, rescues, Sniffari programs) read from Supabase with the public key,
     which can only see published rows. Everything from the database is escaped before it is shown,
     and only http(s) links are used.
   - Every live section has an honest fallback: nothing is invented when data is missing.
   - Wording saved on the edit page is put in as the page loads (see "wording" below). */
(() => {
const S = window.SITE || {};
// A Twin Squawk post's own page (/twin-squawk/its-name/) is built a few minutes after it goes live. Until then, its
// address opens it on the Twin Squawk page instead of "Page not found".
const early = S.scope === "404" && location.pathname.match(/\/twin-squawk\/([a-z0-9][a-z0-9-]{0,79})\/?$/);
if (early) { location.replace(`${S.base || "/"}twin-squawk/#${early[1]}`); return; }
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const h = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// http(s) only, and never "https://someone@site": that's an email typed into a link box, and it would open the wrong site
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && !x.username && !x.password ? x.href : ""; } catch { return ""; } };
// Photos can be full links or paths inside the site, like "assets/photos/dog-zazu.jpg".
const photoUrl = u => { try { return u ? safeUrl(new URL(u, new URL(S.base || "/", location.href)).href) : ""; } catch { return ""; } };
// A photo that fails to load removes itself, so the emoji underneath shows instead. f: its framing from the edit
// page (where it's centered and how far it's zoomed in; site/assets/pagephotos.js).
const frameAttr = f => { const css = window.PagePhotos?.frameCSS(f) || ""; return css ? ` style="${h(css)}"` : ""; };
// small: a place the photo shows small (a card), so its small copy is used where there is one (site/assets/pagephotos.js).
const photoTag = (u, cls = "", f = null, small = false) => {
  const p = photoUrl(u), sm = p && small ? window.PagePhotos?.small(p, f) || "" : "";
  return p ? `<img${cls ? ` class="${cls}"` : ""} src="${h(sm || p)}"${sm ? ` data-full="${h(p)}"` : ""} alt=""${frameAttr(f)} loading="lazy" onerror="${sm ? h(window.PagePhotos.BACK) + "else " : ""}this.remove()">` : "";
};
// what a card or row is in the editor ("animals:<id>"), for the Edit pencils signed-in editors can turn on
const ed = (list, id, name) => (id ? ` data-edit="${h(list)}:${h(id)}" data-edit-name="${h(name || "")}"` : "");
const DAY = 864e5;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const asDate = s => (s ? new Date(s + (s.length === 10 ? "T00:00:00" : "")) : null);
const daysBetween = (a, b) => Math.round((b - a) / DAY);
const monthYear = s => asDate(s)?.toLocaleDateString("en-US", { month: "short", year: "numeric" }) || "";
const fullDate = s => asDate(s)?.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) || "";

// Phrases this script writes itself (labels, empty lists, form replies). Each can be changed on the edit page
// (Page wording → Messages and labels); {names} in curly brackets are filled in here. Saved versions come built
// into the page (S.t), and anything saved since arrives with the rest of the wording below.
const PHRASES = { ...(S.t || {}) };
const t = (key, text, vars = {}) => (PHRASES[key] || text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/* ---------- menu ---------- */
const menu = $("#menu"), menubtn = $(".menubtn");
if (menu && menubtn) {
  menubtn.addEventListener("click", () => {
    const o = menu.classList.toggle("open"); menubtn.setAttribute("aria-expanded", o);
    if (o) menu.style.maxHeight = Math.max(200, innerHeight - menu.getBoundingClientRect().top) + "px"; // the space left below it, so the last link can always be reached
  });
  const close = () => { menu.classList.remove("open"); menubtn.setAttribute("aria-expanded", "false"); };
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && menu.classList.contains("open")) { close(); menubtn.focus(); }
  });
  // close it when a click or keyboard focus moves somewhere else on the page
  document.addEventListener("click", e => { if (menu.classList.contains("open") && !menu.contains(e.target) && !menubtn.contains(e.target)) close(); });
  menu.addEventListener("focusout", e => { if (e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== menubtn) close(); });
}

/* ---------- Supabase reads ---------- */
async function q(table, params) {
  const r = await fetch(`${S.supabaseUrl}/rest/v1/${table}?${params}`, { headers: { apikey: S.supabaseKey } });
  if (!r.ok) throw new Error(`${table}: ${r.status}`);
  return r.json();
}
const cache = {};
const once = (key, fn) => (cache[key] ??= fn());

/* ---------- wording saved on the edit page ----------
   Every text on the page has a key (data-t, data-t-alt, data-t-ph, data-text: see site/wording.mjs). The page is
   built with the wording saved at the time; anything saved or undone since is put right here. Saved text is
   plain: in a block, a blank line starts a new paragraph and a line starting with "## " is a heading. */
const blockHTML = (s, inline) => inline
  ? h(s.trim()).replace(/\n+/g, "<br>")
  : s.trim().split(/\n\s*\n/).map(b => b.startsWith("## ") ? `<h2 class="h2">${h(b.slice(3).trim())}</h2>` : `<p>${h(b.trim()).replace(/\n/g, "<br>")}</p>`).join("");
const wordingLoaded = q("site_text", "select=key,body").then(rows => {
  const by = {};
  for (const r of rows) if (r.body && r.body.trim()) by[r.key] = r.body.trim();
  $$("[data-text]").forEach(el => {
    const b = by[el.dataset.text] ?? el.dataset.textOrig; // a change, or the original back if it was undone
    if (b !== undefined && el.innerHTML !== blockHTML(b, el.tagName === "P")) el.innerHTML = blockHTML(b, el.tagName === "P");
  });
  $$("[data-t]").forEach(el => {
    const b = by[el.dataset.t] ?? el.dataset.tOrig;
    if (b !== undefined && !el.children.length && el.textContent.trim() !== b) el.textContent = b; // never over live content
  });
  $$("[data-t-alt]").forEach(el => { const b = by[el.dataset.tAlt] ?? el.dataset.tOrig; if (b !== undefined) el.alt = b; });
  $$("[data-t-ph]").forEach(el => { const b = by[el.dataset.tPh] ?? el.dataset.tOrig; if (b !== undefined) el.placeholder = b; });
  const title = by[`p.${S.scope}.title`] ?? S.titleOrig;
  if (title && !S.post) document.title = title; // a Twin Squawk post's own page keeps the post's title
  for (const k of Object.keys(PHRASES)) if (!(k in by)) delete PHRASES[k];
  for (const k in by) if (k.startsWith("js.")) PHRASES[k] = by[k];
}).catch(() => {});
// The live sections wait for it (at most a moment), so their phrases are the latest too.
const wordingReady = Promise.race([wordingLoaded, new Promise(ok => setTimeout(ok, 1500))]);
const getGoals = () => once("goals", () => q("goals", "select=id,title,why,price_note,donate_url,photo_url,photo_frame,status,featured,figures_updated_at,met_on,sort,partner:partners(name,slug),bars:goal_bars(label,target,current,sort)&order=sort.asc"));
const getAnimals = () => once("animals", () => q("animals", "select=id,name,species,status,how_many,herd,sort,featured_on,adopted_on,passed_on,transport,note,story,updates,section,listing_url,checked_on,photo_url,photo_frame,journey,created_at,partner:partners(name,slug)&order=featured_on.desc.nullslast,created_at.desc"));
const getPartners = () => once("partners", () => q("partners", "select=id,slug,name,kind,mission,website_url,adopt_url,donate_url,links,sort&order=sort.asc"));
const getSniffari = () => once("sniffari", () => q("sniffari_programs", "select=id,shelter_name,program_name,city,address,signup_url,links,facts,tags,checked_on,sort&order=sort.asc"));
const getCollabs = () => once("collabs", () => q("collabs", "select=id,title,kind,starts_on,ends_on,ongoing,description,link_url,photo_url,photo_frame,sort,partner:partners(slug)&order=sort.asc,starts_on.desc"));

function failed(el, message) {
  el.innerHTML = `<p class="empty">${h(message)}</p>`;
}

/* ---------- shelter goals ---------- */
function goalHTML(g, { heading = "h3", showAllLink = false } = {}) {
  const partner = g.partner?.name || t("js.goal.shelter", "the shelter");
  const bars = (g.bars || []).sort((a, b) => a.sort - b.sort);
  const reported = bars.some(b => b.current !== null && b.current !== undefined);
  const ago = g.figures_updated_at ? daysBetween(asDate(g.figures_updated_at), today()) : null;
  const stale = ago !== null && ago > 14;
  let progress;
  if (!bars.length) progress = "";
  else if (!reported || stale) {
    const goal = bars.map(b => `${Number(b.target).toLocaleString()} ${b.label.toLowerCase()}`).join(" and ");
    progress = `<p class="empty">${h(stale ? t("js.goal.update-coming", "Goal: {goal}. An update is coming from {shelter}.", { goal, shelter: partner })
      : t("js.goal.figures-coming", "Goal: {goal}. Progress figures are coming soon from {shelter}.", { goal, shelter: partner }))}</p>`;
  } else {
    progress = bars.map(b => {
      const cur = Number(b.current || 0), tgt = Number(b.target), pct = Math.min(100, Math.round(cur / tgt * 100));
      const of = t("js.goal.progress", "{now} of {goal}", { now: cur.toLocaleString(), goal: tgt.toLocaleString() });
      return `<div class="bar"><div class="lab"><span>${h(b.label)}</span><span>${h(of)}</span></div><div class="track" role="img" aria-label="${h(of)} ${h(b.label)}"><div class="fill" style="width:${pct}%"></div></div></div>`;
    }).join("");
  }
  const when = g.status === "met" ? t("js.goal.met", "Met {month}", { month: monthYear(g.met_on) })
    : ago === null || stale ? "" : ago === 0 ? t("js.goal.updated-today", "Updated today") : ago === 1 ? t("js.goal.updated-yesterday", "Updated yesterday")
    : t("js.goal.updated-days", "Updated {n} days ago", { n: ago });
  const donate = safeUrl(g.donate_url);
  const give = g.status === "met" ? "" : donate
    ? `<a class="btn light" href="${h(donate)}" target="_blank" rel="noopener">${h(t("js.goal.give", "Give on {shelter}'s page", { shelter: partner }))} <span class="ext" aria-hidden="true">↗</span></a>`
    : `<p class="note" style="margin-top:0">${h(t("js.goal.no-link", "Donation link coming soon."))}</p>`;
  const pic = photoTag(g.photo_url, "", g.photo_frame);
  return `<div class="goal feature"${ed("goals", g.id, g.title)}>
    ${pic ? `<span class="gpic" aria-hidden="true">${pic}</span>` : ""}
    <p class="who">${showAllLink ? h(t("js.goal.label", "Shelter goal")) + " · " : ""}${h(partner)}</p>
    <${heading}>${h(g.title)}</${heading}>
    ${g.why ? `<p class="why">${h(g.why)}</p>` : ""}
    ${g.price_note ? `<span class="price">${h(g.price_note)}</span>` : ""}
    ${progress}
    <div class="meta">${reported ? `<span>${h(t("js.goal.figures-from", "Figures from {shelter}", { shelter: partner }))}</span>` : ""}${when ? `<span>${h(when)}</span>` : ""}</div>
    <div class="btns">${give}${showAllLink ? `<a class="btn onDark" href="${S.base}shelter-goals/">${h(t("js.goal.all", "All shelter goals"))}</a>` : ""}</div>
    ${g.status === "met" ? "" : `<p class="note">${h(t("js.goal.straight-to", "Your gift goes straight to {shelter}. This site never handles money.", { shelter: partner }))}</p>`}
  </div>`;
}
async function renderGoals(el) {
  const mode = el.dataset.goals;
  try {
    let goals = await getGoals();
    await wordingReady;
    if (mode === "featured") goals = goals.filter(g => g.featured && g.status === "active").slice(0, 1);
    else if (mode === "active") goals = goals.filter(g => g.status === "active");
    else if (mode === "met") goals = goals.filter(g => g.status === "met");
    else if (mode.startsWith("partner:")) goals = goals.filter(g => g.partner?.slug === mode.slice(8) && g.status === "active");
    if (!goals.length) {
      const wrap = el.closest("[data-hide-empty]");
      if (wrap) { wrap.hidden = true; return; }
      el.innerHTML = el.hasAttribute("data-empty") ? "" : `<p class="empty">${h(t("js.goal.none", "No active goals right now."))}</p>`;
      return;
    }
    el.innerHTML = goals.map(g => goalHTML(g, { heading: el.dataset.heading || "h3", showAllLink: mode === "featured" })).join("");
  } catch { failed(el, t("js.failed.goals", "Shelter goals couldn't load right now. Please try again in a little while.")); }
}

/* ---------- animals: counts, stat, walls, journey ---------- */
const EMOJI = { dog: "🐶", cat: "🐱", horse: "🐴", bird: "🐦", other: "🐾" };
const STATUS = { adopted: "c-adopted", placed: "c-placed", foster: "c-foster", sanctuary: "c-sanct", looking: "c-wait", unknown: "c-unknown", passed: "c-memory" };
const statusLabel = s => ({
  adopted: t("js.status.adopted", "Adopted"), foster: t("js.status.foster", "In foster"), sanctuary: t("js.status.sanctuary", "In sanctuary"),
  looking: t("js.status.looking", "Still looking"), unknown: t("js.status.unknown", "Status unknown"), passed: t("js.status.passed", "In memory"),
}[s] || t("js.status.placed", "Placed"));
const WHO = S.ownerFirst || "she";
const BG = ["g1", "g2", "g3", "g4", "g5", "g6"];
// an adoption still counts if they later passed away: they did get home
const daysToHome = a => ((a.status === "adopted" || a.status === "passed") && a.featured_on && a.adopted_on) ? daysBetween(asDate(a.featured_on), asDate(a.adopted_on)) : null;
// Happy Tales (the animals page: the wall, the counts and the adoption stat) or the Animal Story Spotlight on Stories
const helped = a => (a.section || "helped") === "helped";
// how many animals one listing is: a bonded pair like "Babe & Buster" is one card but two dogs, and the numbers count dogs
const many = a => Math.max(1, Math.round(Number(a.how_many)) || 1);
const howMany = list => list.reduce((n, a) => n + many(a), 0);

function stats(animals) {
  // Every dog featured at least 90 days ago counts, whatever happened to them: a dog who passed away stays in, so the
  // number is never made to look better. "Home" means adopted (even if they later passed away). Transport runs don't count.
  const dogs = animals.filter(a => helped(a) && a.species === "dog" && !a.transport && a.featured_on);
  const cutoff = today() - 90 * DAY;
  const counted = dogs.filter(a => asDate(a.featured_on) <= cutoff);
  const fast = counted.filter(a => { const d = daysToHome(a); return d !== null && d <= 90; });
  // same dogs as the ratio, a pair's days once for each of them
  const days = counted.flatMap(a => { const d = daysToHome(a); return d === null ? [] : Array(many(a)).fill(d); }).sort((a, b) => a - b);
  return { counted: howMany(counted), fast: howMany(fast), dogs: howMany(dogs), median: days.length ? days[Math.floor(days.length / 2)] : null };
}
const MIN_FOR_STAT = 5; // below this, show her own words, not a number

async function renderStats() {
  const blocks = $$("[data-statblock]");
  if (!blocks.length) return;
  let st = null;
  try { st = stats(await getAnimals()); } catch {}
  await wordingReady;
  blocks.forEach(b => {
    const ready = st && st.counted >= MIN_FOR_STAT;
    $$("[data-when=ready]", b).forEach(x => x.hidden = !ready);
    $$("[data-when=waiting]", b).forEach(x => x.hidden = !!ready);
    if (!ready) return;
    $$("[data-stat]", b).forEach(x => {
      const k = x.dataset.stat;
      x.textContent = k === "ratio" ? t("js.stat.ratio", "{fast} of {counted}", { fast: st.fast, counted: st.counted })
        : k === "median" ? (st.median === null ? t("js.stat.none", "n/a") : t("js.stat.days", "{n} days", { n: st.median })) : k === "dogs" ? String(st.dogs) : x.textContent;
    });
  });
}

function petHTML(a, i) {
  const cls = STATUS[a.status] || STATUS.placed, label = statusLabel(a.status);
  const d = daysToHome(a);
  const sub = a.note || (d !== null ? t("js.animal.home-in", "Home in {n} days", { n: d }) : "");
  const pic = (EMOJI[a.species] || "🐾") + photoTag(a.photo_url, "", a.photo_frame, true);
  return `<li${ed("animals", a.id, a.name)}><button class="pet" type="button" aria-haspopup="dialog" data-id="${h(a.id)}" data-species="${h(a.species || "")}"><span class="ph ${BG[i % 6]}" aria-hidden="true">${pic}</span><span class="bd"><b>${h(a.name)}</b><span class="chip ${cls}">${h(label)}</span>${sub ? `<small>${h(sub)}</small>` : ""}</span></button></li>`;
}
function countsHTML(animals) {
  const c = s => howMany(animals.filter(a => a.status === s));
  return [["adopted", t("js.count.adopted", "adopted")], ["foster", t("js.count.foster", "in foster")], ["sanctuary", t("js.count.sanctuary", "in sanctuary")],
    ["placed", t("js.count.placed", "placed or released")], ["looking", t("js.count.looking", "still looking")], ["unknown", t("js.count.unknown", "status unknown")],
    ["passed", t("js.count.passed", "in memory")]]
    .filter(([s]) => ["adopted", "foster", "looking"].includes(s) || c(s))
    .map(([s, l]) => `<div class="count"><b>${c(s)}</b><span>${h(l)}</span></div>`).join("");
}
let ANIMALS = []; // Animals We've Helped
async function renderAnimals() {
  const walls = $$("[data-wall]"), counts = $$("[data-counts]");
  if (!walls.length && !counts.length) return;
  try { ANIMALS = (await getAnimals()).filter(helped); }
  catch { await wordingReady; walls.forEach(w => failed(w, t("js.failed.animals", "Happy Tails couldn't load right now. Please try again in a little while."))); return; }
  await wordingReady;
  counts.forEach(c => c.innerHTML = countsHTML(ANIMALS));
  walls.forEach(w => {
    // data-skip: outcomes a wall leaves out, like the home page's newest animals, which don't show anyone in memory
    const limit = Number(w.dataset.wall) || Infinity, skip = (w.dataset.skip || "").split(/\s+/).filter(Boolean);
    const draw = filter => {
      const list = ANIMALS.filter(a => (filter === "all" || a.status === filter) && !skip.includes(a.status)).slice(0, limit);
      w.innerHTML = list.length ? list.map(petHTML).join("") : `<li class="empty">${h(t("js.animal.none", "More animals are being added."))}</li>`;
      const live = $(w.dataset.live || "#none");
      const n = howMany(list);
      if (live) live.textContent = n === 1 ? t("js.animal.showing-one", "Showing 1 animal") : t("js.animal.showing", "Showing {n} animals", { n });
    };
    draw("all");
    const group = $(w.dataset.filters || "#none");
    if (group) $$("button[data-f]", group).forEach(b => { if (b.dataset.f !== "all") b.hidden = !ANIMALS.some(a => a.status === b.dataset.f); });
    if (group) $$("button", group).forEach(b => b.addEventListener("click", () => {
      $$("button", group).forEach(x => x.setAttribute("aria-pressed", x === b));
      draw(b.dataset.f);
    }));
  });
}
const dlg = $("#journey"), jshare = $("#jshare");
// Each animal's story has its own link, like animals/#buddy-38c40815: their name, then the start of their id, so a
// link already shared keeps working if their name is changed.
const petKey = a => String(a.id).replace(/-/g, "").slice(0, 8).toLowerCase();
const petHash = a => `#${String(a.name || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "animal"}-${petKey(a)}`;
const PET_HASH = /^#[a-z0-9]+(?:-[a-z0-9]+)*-([a-z0-9]{1,8})$/i;
document.addEventListener("click", async e => {
  const b = e.target.closest(".pet"); if (!b || !dlg) return;
  openPet((await getAnimals().catch(() => [])).find(x => x.id === b.dataset.id));
});
function openPet(a) {
  if (!a || !dlg) return;
  dlg.animal = a;
  $("#jname").textContent = a.name;
  const cls = STATUS[a.status] || STATUS.placed, label = statusLabel(a.status);
  const chip = $("#jchip"); chip.className = "chip " + cls; chip.textContent = label;
  const pic = $("#jpic"); pic.className = "ph " + BG[0]; pic.innerHTML = (EMOJI[a.species] || "🐾") + photoTag(a.photo_url, "", a.photo_frame, true);
  let steps = Array.isArray(a.journey) ? a.journey.filter(s => s && s.label) : [];
  const memory = a.status === "passed";
  if (!steps.length) {
    if (a.featured_on) steps.push({ label: t("js.journey.featured", "Featured"), detail: t("js.journey.video", "Video posted {month}", { month: monthYear(a.featured_on) }) });
    const d = daysToHome(a);
    if (d !== null) steps.push({ label: t("js.journey.adopted", "Adopted"), detail: t("js.journey.home-after", "Home {n} days after the video", { n: d }) });
    else if (!memory) {
      const name = a.partner?.name;
      const via = !name ? "" : a.status === "looking" || a.status === "foster" ? t("js.journey.with", "With {name}", { name })
        : a.status === "sanctuary" ? t("js.journey.at", "At {name}", { name })
        : a.status === "unknown" ? t("js.journey.last-with", "Last known with {name}", { name }) : t("js.journey.through", "Through {name}", { name });
      const lost = a.status === "unknown" ? t("js.journey.unknown", "We've lost touch, so we don't know how they're doing now.") : "";
      steps.push({ label, detail: [a.note, via, lost].filter(Boolean).join(" · ") });
    }
  }
  // someone who has passed away: their journey ends there, quietly, with the month if it's known
  if (memory && !steps.some(s => s.label === label)) steps.push({ label, date: a.passed_on || undefined, detail: a.note || "" });
  // her story, the steps of their journey, then dated updates and notes, newest first
  const story = String(a.story || "").trim(), notes = (Array.isArray(a.updates) ? a.updates : []).filter(n => n && n.text)
    .sort((x, y) => (y.date || "").localeCompare(x.date || ""));
  $("#jstory").innerHTML = story ? blockHTML(story) : "";
  $("#jstory").hidden = !story;
  $("#jsteps-h").hidden = !(story || notes.length); // a heading only when there's more than the steps
  $("#jsteps").innerHTML = steps.length
    ? steps.map(s => `<li><b>${h(s.label)}${s.date ? ` <time datetime="${h(s.date)}">${h(monthYear(s.date))}</time>` : ""}</b>${s.detail ? `<span>${h(s.detail)}</span>` : ""}</li>`).join("")
    : `<li><b>${h(t("js.journey.soon-title", "Their story is being written up"))}</b><span>${h(t("js.journey.soon", "Check back soon."))}</span></li>`;
  $("#jnotes").innerHTML = notes.map(n => `<li>${n.date ? `<time datetime="${h(n.date)}">${h(fullDate(n.date))}</time>` : ""}<p>${h(String(n.text).trim())}</p></li>`).join("");
  $("#jnotes-wrap").hidden = !notes.length;
  $(".jbody", dlg).scrollTop = 0;
  if (jshare) { jshare.dataset.label ??= jshare.textContent; jshare.textContent = jshare.dataset.label; }
  if (!dlg.open) dlg.showModal ? dlg.showModal() : dlg.setAttribute("open", "");
  history.replaceState(null, "", petHash(a));
}
if (dlg) {
  $(".jclose", dlg).addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { if (PET_HASH.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); });
  // Share: the phone's own share menu where there is one, else the link is copied. The link always goes to Happy Tails.
  jshare?.addEventListener("click", async () => {
    const a = dlg.animal; if (!a) return;
    const url = new URL(`${S.base || "/"}animals/${petHash(a)}`, location.href).href;
    if (navigator.share) { try { await navigator.share({ title: a.name, url }); } catch {} return; } // cancelled: nothing to do
    try { await navigator.clipboard.writeText(url); jshare.textContent = t("js.animal.copied", "Link copied ✓"); } catch { jshare.textContent = url; }
  });
  // arriving on (or going to) an animal's link opens their story, on the pages that show the animals
  if ($("[data-wall]")) {
    const fromHash = async () => {
      const m = location.hash.match(PET_HASH); if (!m) return;
      const list = await getAnimals().catch(() => []);
      await wordingReady;
      openPet(list.find(a => petKey(a) === m[1].toLowerCase()));
    };
    fromHash();
    addEventListener("hashchange", fromHash);
  }
}

/* ---------- rescues and their featured dogs ---------- */
const OWN_PAGE = { "willow-woods": "willow-woods/" }; // partners with their own page on this site
async function renderRescues(el) {
  try {
    const [partners, animals] = await Promise.all([getPartners(), getAnimals()]);
    // events and collaborations are extras: a card still shows if they can't load
    const [events, collabs] = await Promise.all([getEvents().catch(() => []), getCollabs().catch(() => [])]);
    await wordingReady;
    const list = partners;
    if (!list.length) {
      el.innerHTML = `<p class="empty">${h(t("js.rescue.none", "More rescues are on the way. Each one appears here once they've said yes to being featured."))}</p>`;
      return;
    }
    el.innerHTML = list.map(p => {
      // dogs still looking come first, then the most recent adoptions
      const order = { looking: 0, foster: 1, adopted: 2 };
      const dogs = animals.filter(a => a.partner?.slug === p.slug && a.status in order)
        .sort((x, y) => order[x.status] - order[y.status]).slice(0, 8);
      const adopt = safeUrl(p.adopt_url), donate = safeUrl(p.donate_url);
      return `<div class="rescue"${ed("partners", p.id, p.name)}><div class="top"><div class="logo" aria-hidden="true">${h(p.name.slice(0, 1))}</div><div><h3>${h(p.name)}</h3></div></div>
        <div class="bd">${p.mission ? `<p>${h(p.mission)}</p>` : ""}
        ${dogs.length ? `<div class="minis">${dogs.map((a, i) => {
          const live = safeUrl(a.listing_url), d = daysToHome(a);
          return `<div class="mini"${ed("animals", a.id, a.name)}><div class="ph ${BG[i % 6]}" aria-hidden="true">${EMOJI[a.species] || "🐾"}${photoTag(a.photo_url, "", a.photo_frame, true)}</div><b>${h(a.name)}</b><span class="chip ${STATUS[a.status]}"${a.status === "looking" ? ' style="background:var(--wash)"' : ""}>${h(statusLabel(a.status))}</span>
            ${a.status === "looking" && a.checked_on ? `<small>${h(t("js.rescue.checked", "Checked {date}", { date: new Date(a.checked_on + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) }))}</small>` : d !== null ? `<small>${h(t("js.animal.home-in", "Home in {n} days", { n: d }))}</small>` : ""}
            ${a.status === "looking" && live ? `<a href="${h(live)}" target="_blank" rel="noopener">${h(t("js.rescue.listing", "Live listing"))} ↗</a>` : ""}</div>`;
        }).join("")}</div>` : ""}
        ${extrasHTML(events.filter(e => e.partner?.slug === p.slug), collabs.filter(c => c.partner?.slug === p.slug), p.links)}
        <div class="btns">${OWN_PAGE[p.slug] ? `<a class="btn royal" href="${S.base}${OWN_PAGE[p.slug]}">${h(t("js.rescue.horses", "Meet the horses"))}</a>` : ""}${safeUrl(p.website_url) ? `<a class="btn ghost" href="${h(safeUrl(p.website_url))}" rel="noopener">${h(t("js.rescue.site", "Visit their site"))} <span class="ext" aria-hidden="true">↗</span></a>` : ""}${adopt ? `<a class="btn ocean" href="${h(adopt)}" target="_blank" rel="noopener">${h(t("js.rescue.adopt", "Adopt or foster from {rescue}", { rescue: p.name }))} <span class="ext" aria-hidden="true">↗</span></a>` : ""}${donate ? `<a class="btn ghost" href="${h(donate)}" target="_blank" rel="noopener">${h(t("js.rescue.donate", "Donate on their page"))} <span class="ext" aria-hidden="true">↗</span></a>` : ""}</div>
        </div></div>`;
    }).join("");
  } catch { failed(el, t("js.failed.rescues", "Rescues couldn't load right now. Please try again in a little while.")); }
}

/* horses at a partner, grouped by herd (Willow Woods page) */
// animals grouped by herd (the "Herd" field), in each herd's order; rest names the group without a herd
function herdsHTML(animals, rest) {
  const herds = [...new Set(animals.map(a => a.herd || ""))].sort((a, b) => (a === "") - (b === "") || a.localeCompare(b));
  return `<div class="herds">${herds.map(herd => `<div class="herd"><h3>${h(herd || rest)}</h3>
    <ul class="wall" style="margin-top:12px">${animals.filter(a => (a.herd || "") === herd).sort((a, b) => (a.sort ?? 100) - (b.sort ?? 100)).map(petHTML).join("")}</ul></div>`).join("")}</div>`;
}
async function renderHorses(el) {
  try {
    const horses = (await getAnimals()).filter(a => a.partner?.slug === el.dataset.horses && a.species === "horse");
    await wordingReady;
    if (!horses.length) { el.innerHTML = `<p class="empty">${h(t("js.horse.none", "The horses are being added."))}</p>`; return; }
    el.innerHTML = herdsHTML(horses, t("js.horse.more", "More horses"));
  } catch { failed(el, t("js.failed.horses", "The horses couldn't load right now. Please try again in a little while.")); }
}

/* Animal Story Spotlight (on the Stories page): animals in their forever homes and sanctuaries, by where they live.
   data-heading sets the level of each home's heading (h3 under the section's own heading). */
async function renderSpotlight(el) {
  const hx = /^h[2-4]$/.test(el.dataset.heading || "") ? el.dataset.heading : "h2";
  let list;
  try { list = (await getAnimals()).filter(a => !helped(a)); }
  catch { await wordingReady; failed(el, t("js.failed.spotlight", "The spotlight couldn't load right now. Please try again in a little while.")); return; }
  await wordingReady;
  if (!list.length) { el.innerHTML = `<p class="empty">${h(t("js.spotlight.none", "The first stories are on their way."))}</p>`; return; }
  const homes = [...new Set(list.map(a => a.partner?.slug || ""))].sort((a, b) => (a === "") - (b === "") || a.localeCompare(b));
  el.innerHTML = homes.map(slug => {
    const here = list.filter(a => (a.partner?.slug || "") === slug), name = here[0].partner?.name;
    const page = OWN_PAGE[slug] ? `<a class="more" href="${h(S.base + OWN_PAGE[slug])}">${h(t("js.spotlight.visit", "More about {name}", { name }))}</a>` : "";
    return `<div class="spot-home"><${hx} class="${hx === "h2" ? "h2" : "spot-h"}">${h(name ? t("js.spotlight.at", "At {name}", { name }) : t("js.spotlight.more", "More stories"))}</${hx}>${page}
      ${herdsHTML(here, here.every(a => a.species === "horse") ? t("js.horse.more", "More horses") : t("js.spotlight.meet", "Meet them"))}</div>`;
  }).join("");
}

/* upcoming events for a partner (Willow Woods page and the rescue cards) */
const getEvents = () => once("events", () => q("events", "select=id,title,starts_on,time_text,place,link_url,partner:partners(slug)&order=starts_on.asc"));
const eventsHTML = list => `<ul class="events">${list.map(e => {
  const d = asDate(e.starts_on), link = safeUrl(e.link_url);
  return `<li${ed("events", e.id, e.title)}><span class="when"><b>${d.toLocaleDateString("en-US", { month: "short" })}</b>${d.getDate()}</span><span class="what"><b>${link ? `<a href="${h(link)}" rel="noopener">${h(e.title)}</a>` : h(e.title)}</b><span>${h([d.toLocaleDateString("en-US", { weekday: "long" }), e.time_text, e.place].filter(Boolean).join(" · "))}</span></span></li>`;
}).join("")}</ul>`;
async function renderEvents(el) {
  try {
    const list = (await getEvents()).filter(e => !el.dataset.events || e.partner?.slug === el.dataset.events);
    await wordingReady;
    if (!list.length) { el.innerHTML = `<p class="empty">${h(t("js.event.none", "New events are shared here as they're announced."))}</p>`; return; }
    el.innerHTML = eventsHTML(list);
  } catch { failed(el, t("js.failed.events", "Events couldn't load right now. Please try again in a little while.")); }
}

/* collaborations with a rescue: coming up, happening now and done, from their dates */
const isoToday = () => new Date().toLocaleDateString("en-CA");
const collabWhen = c => { const now = isoToday(); return c.starts_on > now ? "soon" : c.ongoing || (c.ends_on || c.starts_on) >= now ? "now" : "past"; };
const collabDates = c => {
  const a = fullDate(c.starts_on);
  if (c.ongoing) return t("js.collab.since", "Since {date}", { date: a });
  return c.ends_on && c.ends_on !== c.starts_on ? t("js.collab.range", "{from} to {to}", { from: a, to: fullDate(c.ends_on) }) : a;
};
function collabsHTML(list) {
  const groups = [["now", t("js.collab.now", "Happening now")], ["soon", t("js.collab.soon", "Coming up")], ["past", t("js.collab.past", "Done together")]];
  return groups.map(([w, label]) => {
    const here = list.filter(c => collabWhen(c) === w).sort((a, b) => (a.sort ?? 100) - (b.sort ?? 100) || (w === "soon" ? a.starts_on.localeCompare(b.starts_on) : b.starts_on.localeCompare(a.starts_on)));
    if (!here.length) return "";
    return `<div class="cgroup"><p class="clabel">${h(label)}</p><ul class="collabs">${here.map((c, i) => {
      const link = safeUrl(c.link_url), pic = photoTag(c.photo_url, "", c.photo_frame);
      return `<li${ed("collabs", c.id, c.title)}>${pic ? `<span class="ph ${BG[i % 6]}" aria-hidden="true">${pic}</span>` : ""}<div><b>${link ? `<a href="${h(link)}" target="_blank" rel="noopener">${h(c.title)} <span class="ext" aria-hidden="true">↗</span></a>` : h(c.title)}</b>
        <small>${h([c.kind, collabDates(c)].filter(Boolean).join(" · "))}</small>${c.description ? `<p>${h(c.description)}</p>` : ""}</div></li>`;
    }).join("")}</ul></div>`;
  }).join("");
}
// extra links a rescue or program wants shared, like how they prefer donations
const linksHTML = links => {
  const ok = (Array.isArray(links) ? links : []).filter(l => l && l.label && safeUrl(l.url));
  return ok.length ? `<ul class="xlinks">${ok.map(l => `<li><a href="${h(safeUrl(l.url))}" target="_blank" rel="noopener">${h(l.label)} <span class="ext" aria-hidden="true">↗</span></a></li>`).join("")}</ul>` : "";
};
// the extra parts of a rescue's card, each only when it has something in it
function extrasHTML(events, collabs, links) {
  const more = linksHTML(links);
  return (events.length ? `<div class="rsub"><h4>${h(t("js.rescue.events", "Upcoming events"))}</h4>${eventsHTML(events)}</div>` : "")
    + (collabs.length ? `<div class="rsub"><h4>${h(t("js.rescue.collabs", "Working together"))}</h4>${collabsHTML(collabs)}</div>` : "")
    + (more ? `<div class="rsub"><h4>${h(t("js.rescue.links", "More from them"))}</h4>${more}</div>` : "");
}
async function renderPartnerLinks(el) {
  let more = "";
  try { more = linksHTML((await getPartners()).find(p => p.slug === el.dataset.partnerLinks)?.links); } catch { return; }
  if (!more) return;
  el.innerHTML = more;
  el.closest("[data-show-when-filled]")?.removeAttribute("hidden");
}
async function renderCollabs(el) {
  let list = [];
  try { list = (await getCollabs()).filter(c => c.partner?.slug === el.dataset.collabs); } catch { return; }
  if (!list.length) return;
  await wordingReady;
  el.innerHTML = collabsHTML(list);
  el.closest("[data-show-when-filled]")?.removeAttribute("hidden");
}

/* ---------- Sniffari programs ---------- */
// shelter-run programs (day outs, fostering), with filter buttons that hide when nothing has their tag
function programList(el, programs, o) {
  const group = $(el.dataset.filters || "#none"), live = $(el.dataset.live || "#none");
  const draw = f => {
    const list = programs.filter(p => f === "all" || (p.tags || []).includes(f));
    el.innerHTML = list.length ? list.map(p => {
      const url = safeUrl(p.signup_url);
      return `<article class="sn"${ed(o.edit, p.id, p.program_name || p.shelter_name)}><h3>${h(p.shelter_name)}</h3>${p.program_name || p.city ? `<span class="prog">${h([p.program_name, p.city].filter(Boolean).join(" · "))}</span>` : ""}
        ${p.address ? `<p class="small">${h(p.address)}</p>` : ""}
        ${(p.facts || []).length ? `<div class="facts">${p.facts.map(f => `<span>${h(f)}</span>`).join("")}</div>` : ""}
        ${p.checked_on ? `<p class="small">${h(t("js.program.checked", "Details checked {date}", { date: new Date(p.checked_on + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) }))}</p>` : ""}
        ${url ? `<div class="btns"><a class="btn ocean" href="${h(url)}" target="_blank" rel="noopener">${h(o.signup)} <span class="ext" aria-hidden="true">↗</span></a></div>` : ""}
        ${linksHTML(p.links)}</article>`;
    }).join("") : `<p class="empty">${h(programs.length ? t("js.program.no-match", "No programs match that yet.") : o.none)}</p>`;
    if (live) live.textContent = list.length === 1 ? t("js.program.showing-one", "Showing 1 program") : t("js.program.showing", "Showing {n} programs", { n: list.length });
  };
  draw("all");
  if (group) {
    if (!programs.length) group.hidden = true;
    $$("button", group).forEach(b => { if (b.dataset.s !== "all" && !programs.some(p => (p.tags || []).includes(b.dataset.s))) b.hidden = true; });
    $$("button", group).forEach(b => b.addEventListener("click", () => { $$("button", group).forEach(x => x.setAttribute("aria-pressed", x === b)); draw(b.dataset.s); }));
  }
}
async function renderSniffari(el) {
  let programs;
  try { programs = await getSniffari(); } catch { await wordingReady; failed(el, t("js.failed.programs", "Day-out programs couldn't load right now. Please try again in a little while.")); return; }
  await wordingReady;
  programList(el, programs, { edit: "sniffari", signup: t("js.program.signup", "Sign up on their page"), none: t("js.program.none", "The first programs are being confirmed with the shelters. Run one? Use the form below.") });
  // programs that offer sleepovers also get their own short list, which stays hidden until there's one
  const sleep = $("[data-sleepovers]"), stays = programs.filter(p => (p.tags || []).includes("sleepover"));
  if (sleep && stays.length) {
    sleep.innerHTML = `<ul class="res">${stays.map(p => {
      const url = safeUrl(p.signup_url);
      return `<li${ed("sniffari", p.id, p.program_name || p.shelter_name)}>${url ? `<a href="${h(url)}" target="_blank" rel="noopener">${h(p.shelter_name)} <span class="ext" aria-hidden="true">↗</span></a>` : `<b>${h(p.shelter_name)}</b>`}
        ${p.program_name || p.city ? `<small>${h([p.program_name, p.city].filter(Boolean).join(" · "))}</small>` : ""}</li>`;
    }).join("")}</ul>`;
    sleep.closest("[data-show-when-filled]")?.removeAttribute("hidden");
  }
}

/* ---------- Foster: the foster programs at the shelters and rescues, and how many are free ---------- */
async function renderFosters(el) {
  let programs;
  try { programs = await q("foster_programs", "select=id,shelter_name,program_name,city,facts,tags,signup_url,links,checked_on,sort&order=sort.asc,shelter_name.asc"); }
  catch { await wordingReady; failed(el, t("js.failed.fosters", "Foster programs couldn't load right now. Please try again in a little while.")); return; }
  await wordingReady;
  programList(el, programs, { edit: "fosters", signup: t("js.foster.apply", "Apply on their page"), none: t("js.foster.none", "Foster programs around Hampton Roads are being added here.") });
  const free = programs.filter(p => (p.tags || []).includes("free")).length;
  $$("[data-foster-free]").forEach(x => {
    if (!programs.length) return;
    x.textContent = free === programs.length ? t("js.foster.free-all", "All {n} programs listed here are free to foster, with the animal's care covered.", { n: programs.length })
      : t("js.foster.free-some", "{free} of the {n} programs listed here are free to foster, with the animal's care covered.", { free, n: programs.length });
    x.hidden = false;
  });
}

/* "Leave this page quickly" (Caring for Yourself, and the corner button on Help): swaps the page for Google, so Back doesn't bring it up again */
document.addEventListener("click", e => {
  const a = e.target.closest("[data-quick-exit]");
  if (a) { e.preventDefault(); location.replace(a.href); }
});

/* ---------- forms: everything goes to the write-only inbox ---------- */
const TOPIC = { partner: "partner", sniffari: "sniffari", request: "request" };
$$("form[data-form]").forEach(form => form.addEventListener("submit", async e => {
  e.preventDefault();
  const msg = $(".formmsg", form), btn = $("button[type=submit]", form);
  const fd = new FormData(form);
  const thanks = () => t("js.form.thanks", "Thanks! Your message reached {name}. Replies can take a week or two.", { name: WHO });
  if (fd.get("website")) { form.reset(); msg.className = "formmsg is-ok"; msg.textContent = thanks(); return; } // bot trap
  const topic = TOPIC[form.dataset.form] || fd.get("topic") || "other";
  const details = {};
  for (const [k, v] of fd.entries()) if (!["topic", "name", "email", "body", "website"].includes(k) && v) details[k] = details[k] ? [].concat(details[k], v) : v;
  btn.disabled = true; msg.className = "formmsg"; msg.textContent = t("js.form.sending", "Sending…");
  try {
    const r = await fetch(`${S.supabaseUrl}/rest/v1/rpc/submit_message`, {
      method: "POST", headers: { apikey: S.supabaseKey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_topic: topic, p_email: fd.get("email"), p_name: fd.get("name") || null, p_body: fd.get("body") || null, p_details: details, p_page: location.pathname.slice(0, 200) }),
    });
    if (!r.ok) {
      const why = await r.text();
      throw new Error(/slow down/.test(why) ? "slow" : /bad email/.test(why) ? "email" : "fail");
    }
    form.reset();
    msg.className = "formmsg is-ok";
    msg.textContent = topic === "help" ? t("js.form.thanks-help", "Thanks, {name} will see this. Replies can take a little while.", { name: WHO })
      : topic === "request" ? t("js.form.thanks-request", "Thanks! {name} reads every request, but can't answer them all. Keep an eye on her channels.", { name: WHO }) : thanks();
  } catch (err) {
    msg.className = "formmsg is-err";
    msg.textContent = err.message === "slow" ? t("js.form.slow", "That's a lot of messages from this email in the last hour. Please try again later.")
      : err.message === "email" ? t("js.form.email", "That email address doesn't look right. Please check it.")
      : t("js.form.failed", "Couldn't send right now. Please try again, or message {name} on TikTok or Instagram.", { name: WHO });
  } finally { btn.disabled = false; }
}));

/* ---------- Send a Video: links to videos for reaction episodes ----------
   Goes to the write-only submit_video function. What's sent stays private: only editors see it, on the edit page's
   Reaction videos screen. */
$$("form[data-video-form]").forEach(form => form.addEventListener("submit", async e => {
  e.preventDefault();
  const msg = $(".formmsg", form), btn = $("button[type=submit]", form);
  const fd = new FormData(form), val = k => String(fd.get(k) || "").trim() || null;
  const thanks = () => t("js.video.thanks", "Thank you! Your video reached {name}. If she reacts to it, you'll be credited the way you asked.", { name: WHO });
  if (fd.get("website")) { form.reset(); msg.className = "formmsg is-ok"; msg.textContent = thanks(); return; } // bot trap
  btn.disabled = true; msg.className = "formmsg"; msg.textContent = t("js.form.sending", "Sending…");
  try {
    let r;
    try {
      r = await fetch(`${S.supabaseUrl}/rest/v1/rpc/submit_video`, {
        method: "POST", headers: { apikey: S.supabaseKey, "Content-Type": "application/json" },
        body: JSON.stringify({ p_url: val("url"), p_email: val("email"), p_made_by: val("made_by"), p_credit: val("credit"), p_note: val("note"),
          p_own_or_ok: fd.get("own") === "yes", p_react_ok: fd.get("react") === "yes" }),
      });
    } catch { throw new Error("fail"); }
    if (!r.ok) {
      const why = await r.text();
      throw new Error(/slow down/.test(why) ? "slow" : /bad email/.test(why) ? "email" : /bad link/.test(why) ? "link" : /needs ok/.test(why) ? "ok" : "fail");
    }
    form.reset();
    msg.className = "formmsg is-ok"; msg.textContent = thanks();
  } catch (err) {
    msg.className = "formmsg is-err";
    msg.textContent = ({
      slow: () => t("js.video.slow", "That's a lot of videos in the last hour. Please try again later."),
      email: () => t("js.form.email", "That email address doesn't look right. Please check it."),
      link: () => t("js.video.link", "That link doesn't look right. It should start with https://"),
      ok: () => t("js.video.ok", "Please tick the boxes under \"Before you send\" first."),
    }[err.message] || (() => t("js.video.failed", "Couldn't send right now. Please try again, or send the link to {name} on TikTok or Instagram.", { name: WHO })))();
  } finally { btn.disabled = false; }
}));

/* ---------- hanging photo wall (homepage navigation) ---------- */
/* Each layout lists which photo (by its place in the HTML list) hangs on each strand, top to bottom.
   Rows read left to right in list order, so the reading order matches what's on screen. */
const HW_NARROW = { n: 3, map: [[0, 3, 6], [1, 4, 7], [2, 5, 8]],
  rot: [[-4, 3.5, -2], [5, -2.5, 4], [-2.5, 4.5, -3.5]], drop: [[0.14, 1.30, 2.46], [0.34, 1.50, 2.66], [0.04, 1.20, 2.36]] };
const HW_WIDE = { n: 5, map: [[0, 5], [1, 6], [2, 7], [3, 8], [4]],
  rot: [[-4, 3], [5, -2.5], [-2.5, 4.5], [3.5, -4], [-3]], drop: [[0.14, 1.36], [0.40, 1.62], [0.22, 1.44], [0.48, 1.70], [0.08]] };
// a photo on the wall: a path in the site ("assets/photos/…"), or one changed from the edit page (a full link),
// framed by data-frame when it's been framed on the edit page
const wallFrame = d => { try { return d.frame ? JSON.parse(d.frame) : null; } catch { return null; } };
const wallImg = (u, f) => { const p = photoUrl(u); return p ? `<img src="${h(p)}" alt=""${frameAttr(f)} onerror="this.remove()">` : ""; };
// changing one after the wall is up (photos changed on the edit page since the page was built)
const setWallPhoto = (li, u, f) => {
  li.dataset.img = u;
  if (f) li.dataset.frame = JSON.stringify(f); else delete li.dataset.frame;
  const pic = $(".pic", li);
  if (pic) { $("img", pic)?.remove(); pic.insertAdjacentHTML("beforeend", wallImg(u, f)); }
};
const hw = $("#hangwall");
if (hw) {
  const hwsvg = $("#hwsvg"), hangs = $$("#hwlist .hang"), NS = "http://www.w3.org/2000/svg";
  const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  hangs.forEach(li => {
    const a = $(".snap", li), label = a.textContent.trim(), d = li.dataset;
    const img = wallImg(d.img, wallFrame(d));
    // the label keeps the link's wording key, so saved wording still finds it
    const key = a.dataset.t ? ` data-t="${h(a.dataset.t)}"${a.dataset.tOrig ? ` data-t-orig="${h(a.dataset.tOrig)}"` : ""}` : "";
    a.removeAttribute("data-t"); a.removeAttribute("data-t-orig");
    a.innerHTML = `<span class="pic ${h(d.g)}" aria-hidden="true">${d.e}${img}</span><span class="lab"${key}>${h(label)}</span>`;
    li.insertAdjacentHTML("afterbegin", '<span class="clip" aria-hidden="true"></span>');
  });
  let lastW = 0;
  const layout = () => {
    const W = hw.clientWidth; if (!W) return; lastW = W;
    const L = W >= 760 ? HW_WIDE : HW_NARROW, n = L.n, colW = W / n;
    const pw = Math.min(colW * (n === 3 ? 0.72 : 0.74), n === 5 ? 132 : 150), cap = 48, ph = pw * 1.25 + cap + 5;
    const y0 = 16, sag = Math.min(W * 0.05, 44), cy = x => { const t = x / W; return y0 + 4 * sag * t * (1 - t); };
    hwsvg.innerHTML = "";
    let maxY = 0; const strands = [], pos = [];
    for (let i = 0; i < n; i++) {
      const x = colW * (i + 0.5), top = cy(x), tops = L.drop[i].map(d => top + d * ph + 10);
      strands.push({ x, top, end: tops[tops.length - 1] + ph * 0.5 });
      L.map[i].forEach((idx, j) => pos[idx] = { x, top: tops[j], r: L.rot[i][j], strand: i, j });
      maxY = Math.max(maxY, tops[tops.length - 1] + ph + pw * 0.12);
    }
    const H = maxY + 8; hw.style.height = H + "px"; hwsvg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const defs = svgEl("defs", {});
    defs.innerHTML =
      '<pattern id="twist" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="6" height="6" fill="#D8C6A8"/><rect width="2.6" height="6" fill="#C2AB88"/><rect x="2.6" width=".7" height="6" fill="#EADCC3"/></pattern>' +
      '<linearGradient id="ropeShade" x1="0" x2="1"><stop offset="0" stop-color="#5A4630" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#5A4630" stop-opacity=".32"/></linearGradient>' +
      '<radialGradient id="wood" cx=".36" cy=".32" r=".75"><stop offset="0" stop-color="#F1E1C6"/><stop offset=".55" stop-color="#D9BE96"/><stop offset="1" stop-color="#B38F64"/></radialGradient>' +
      '<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.2" stdDeviation="1" flood-color="#352262" flood-opacity=".28"/></filter>' +
      '<radialGradient id="glow"><stop offset="0" stop-color="#FFFDF2"/><stop offset=".35" stop-color="#FFF1B8" stop-opacity=".95"/><stop offset="1" stop-color="#FFE680" stop-opacity="0"/></radialGradient>';
    hwsvg.appendChild(defs);
    strands.forEach(s => {
      const rw = 3.4;
      hwsvg.appendChild(svgEl("rect", { x: s.x - rw / 2, y: s.top, width: rw, height: s.end - s.top, fill: "url(#twist)", filter: "url(#soft)" }));
      hwsvg.appendChild(svgEl("rect", { x: s.x - rw / 2, y: s.top, width: rw, height: s.end - s.top, fill: "url(#ropeShade)" }));
      hwsvg.appendChild(svgEl("ellipse", { cx: s.x, cy: s.top + 1, rx: 3.2, ry: 2.4, fill: "#C9B190" }));
    });
    hwsvg.appendChild(svgEl("path", { d: `M0 ${y0} Q ${W / 2} ${y0 + 2 * sag} ${W} ${y0}`, stroke: "url(#twist)", "stroke-width": 2.6, fill: "none", filter: "url(#soft)" }));
    const r = Math.max(4, Math.min(6.2, W / 90)), beads = svgEl("g", { filter: "url(#soft)" });
    for (let x = r + 6; x < W - r - 6; x += r * 2.12) beads.appendChild(svgEl("circle", { cx: x, cy: cy(x), r, fill: "url(#wood)" }));
    hwsvg.appendChild(beads);
    let d = ""; const pts = [];
    for (let x = 0; x <= W; x += 4) { const y = y0 + sag + ph * 0.62 + Math.sin(x / W * Math.PI * 2.2 + 0.6) * ph * 0.42 + x / W * ph * 0.35; d += (x ? "L" : "M") + x + " " + y.toFixed(1); pts.push([x, y]); }
    hwsvg.appendChild(svgEl("path", { d, stroke: "#CDB89A", "stroke-width": 1, fill: "none", opacity: .8 }));
    const step = Math.max(26, W / 14);
    pts.filter((p, k) => k % Math.round(step / 4) === 0).forEach((p, k) => {
      const g = svgEl("circle", { cx: p[0], cy: p[1], r: Math.max(9, pw * 0.09), fill: "url(#glow)", class: "light" });
      g.style.setProperty("--t", (1.1 + (k * 0.29) % 0.5).toFixed(2) + "s"); hwsvg.appendChild(g);
    });
    hangs.forEach((li, idx) => {
      const p = pos[idx]; if (!p) return; li.dataset.strand = p.strand;
      li.style.cssText = `left:${p.x - pw / 2 - 5}px;top:${p.top}px;width:${pw + 10}px;--r:${p.r}deg;--d:${(2.0 + ((p.strand * 3 + p.j * 5) % 4) * 0.15).toFixed(2)}s;animation-delay:-${((p.strand + p.j) * 0.4).toFixed(1)}s`;
      $(".lab", li).style.minHeight = cap + "px";
    });
  };
  hw.addEventListener("click", e => {
    const a = e.target.closest(".snap"); if (!a) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new-tab clicks work normally
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    const me = a.closest(".hang"), strand = me.dataset.strand;
    hangs.forEach(li => {
      if (li.dataset.strand !== strand) return;
      const self = li === me;
      li.classList.remove("swing"); void li.offsetWidth;
      li.style.setProperty("--amp", (self ? 16 : 6) + "deg");
      li.style.setProperty("--sd", (self ? 0.9 : 1.0) + "s");
      li.style.animationDelay = self ? "0s" : "0.06s";
      li.classList.add("swing");
    });
    setTimeout(() => { location.href = a.href; }, 320);
  });
  // coming back with the browser's Back button: clear the finished swing
  addEventListener("pageshow", () => hangs.forEach(li => li.classList.remove("swing")));
  let resizing; addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(() => { if (hw.clientWidth !== lastW) layout(); }, 120); });
  layout();
}

/* ---------- the help lists, city by city: Help Keeping Your Pet, Caring for Yourself and Wildlife ----------
   Each listing says which places it helps (help_resources.cities): the seven cities, all of Hampton Roads, or
   Further Abroad (online, nationwide, statewide, or based outside the area). A page lists the kinds of help it shows
   in [data-needs], each with its heading, and gets a section per place that has some, with buttons to jump to each. */
const PLACES = () => [["virginia-beach", t("js.place.virginia-beach", "Virginia Beach")], ["norfolk", t("js.place.norfolk", "Norfolk")],
  ["chesapeake", t("js.place.chesapeake", "Chesapeake")], ["portsmouth", t("js.place.portsmouth", "Portsmouth")], ["suffolk", t("js.place.suffolk", "Suffolk")],
  ["hampton", t("js.place.hampton", "Hampton")], ["newport-news", t("js.place.newport-news", "Newport News")],
  ["hampton-roads", t("js.place.hampton-roads", "All of Hampton Roads")], ["further", t("js.place.further", "Further Abroad")]];
function helpItem(r, place) {
  const link = safeUrl(r.link_url), more = safeUrl(r.more_url);
  // the call button dials the first number, so a phone like "(757) 427-0071, option 1" still works; 988 and 211 too
  const tel = (String(r.phone || "").match(/\+?\d[\d\s().-]{5,}\d/) || String(r.phone || "").match(/^(?:988|[2-9]11)\b/) || [""])[0].replace(/[^\d+]/g, "");
  const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email || "") ? r.email : "";
  // where it is, unless that's just the city it's listed under
  const area = r.area && r.area.trim().toLowerCase() !== place.toLowerCase() ? r.area : "";
  const reach = [area ? h(area) : "", r.phone ? (tel ? `<a href="tel:${h(tel)}">${h(r.phone)}</a>` : h(r.phone)) : "", email ? `<a href="mailto:${h(email)}">${h(email)}</a>` : ""].filter(Boolean);
  return `<li${ed("help", r.id, r.name)}>${r.kind ? `<em class="kind">${h(r.kind)}</em>` : ""}${link ? `<a href="${h(link)}" target="_blank" rel="noopener">${h(r.name)} <span class="ext" aria-hidden="true">↗</span></a>` : `<b>${h(r.name)}</b>`}
    ${r.description ? `<span>${h(r.description)}</span>` : ""}
    ${r.best_for ? `<span><b>${h(t("js.help.best-for", "Best for:"))}</b> ${h(r.best_for)}</span>` : ""}
    ${r.caution ? `<span class="caution" role="note">${h(r.caution)}</span>` : ""}
    ${more ? `<a class="more" href="${h(more)}" target="_blank" rel="noopener">${h(r.more_label || t("js.help.more", "More from them"))} <span class="ext" aria-hidden="true">↗</span></a>` : ""}
    ${reach.length ? `<small>${reach.join(" · ")}</small>` : ""}</li>`;
}
async function renderHelp() {
  const out = $("[data-cities]"), defs = $("[data-needs]"), shows = $$("[data-help-for]");
  if (!(out && defs) && !shows.length) return;
  let rows = [];
  try { rows = await q("help_resources", "select=id,category,name,kind,description,best_for,caution,link_url,more_url,more_label,phone,email,area,cities&order=sort.asc,name.asc"); } catch { return; }
  await wordingReady;
  // parts of the page about one kind of help, and links to them, show once some is listed
  shows.forEach(el => { if (rows.some(r => r.category === el.dataset.helpFor)) el.removeAttribute("hidden"); });
  if (!out || !defs) return;
  const needs = $$("[data-need]", defs);
  const places = PLACES().map(([k, name]) => ({ k, name,
    groups: needs.map(n => [n, rows.filter(r => r.category === n.dataset.need && (r.cities || []).includes(k))]).filter(([, list]) => list.length) }))
    .filter(p => p.groups.length);
  if (!places.length) { out.hidden = true; return; } // nothing listed yet: no "loading" note either
  const nav = $("[data-city-nav]");
  out.innerHTML = places.map(p => `<div class="city" id="${p.k}"><h3>${h(p.name)}</h3><div class="groups">${p.groups.map(([n, list]) =>
    `<div class="group">${n.innerHTML}<ul class="res">${list.map(r => helpItem(r, p.name)).join("")}</ul></div>`).join("")}</div>${nav ? `<a class="totop" href="#city-nav">${h(t("js.place.top", "↑ Pick another city"))}</a>` : ""}</div>`).join("");
  if (nav) {
    nav.insertAdjacentHTML("beforeend", `<span class="placebtns">${places.map(p => `<a href="#${p.k}">${h(p.name)}</a>`).join("")}</span>`);
    nav.hidden = false;
  }
  // a link straight to a city (like …/help/#norfolk) lands there once its section is in
  const want = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (want && out.contains(want)) want.scrollIntoView();
}

/* ---------- Rescues on Sniffari: day-out videos and her dog-friendly places ----------
   Each part of the page stays hidden until it has something in it. Videos are links to where they were posted,
   not embeds, so no outside scripts or cookies load on the page. */
const platform = u => {
  let host = "";
  try { host = new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
  return /(^|\.)tiktok\.com$/.test(host) ? "TikTok" : /(^|\.)instagram\.com$/.test(host) ? "Instagram" : /(^|\.)(youtube\.com|youtu\.be)$/.test(host) ? "YouTube"
    : /(^|\.)(facebook\.com|fb\.watch)$/.test(host) ? "Facebook" : "";
};
async function renderVideos(el) {
  let rows = [];
  try { rows = (await q("videos", "select=id,title,url,posted_on,note,photo_url,photo_frame&order=sort.asc,posted_on.desc.nullslast,created_at.desc")).filter(v => safeUrl(v.url)); } catch { return; }
  if (!rows.length) return;
  await wordingReady;
  el.innerHTML = rows.map((v, i) => {
    const where = platform(v.url), watch = where ? t("js.video.watch", "Watch on {site}", { site: where }) : t("js.video.watch-it", "Watch the video");
    return `<li${ed("videos", v.id, v.title)}><a class="vid" href="${h(safeUrl(v.url))}" target="_blank" rel="noopener"><span class="ph ${BG[i % 6]}" aria-hidden="true">🎬${photoTag(v.photo_url, "", v.photo_frame)}<span class="play">▶</span></span>
      <span class="bd"><b>${h(v.title)}</b>${v.note ? `<span>${h(v.note)}</span>` : ""}<small>${h([v.posted_on ? fullDate(v.posted_on) : "", watch].filter(Boolean).join(" · "))} <span aria-hidden="true">↗</span></small></span></a></li>`;
  }).join("");
  el.closest("[data-show-when-filled]")?.removeAttribute("hidden");
}
async function renderPlaces(el) {
  let rows = [];
  try { rows = await q("places", "select=id,name,area,why,link_url,photo_url,photo_frame&order=sort.asc,name.asc"); } catch { return; }
  if (!rows.length) return;
  await wordingReady;
  el.innerHTML = rows.map((p, i) => {
    const link = safeUrl(p.link_url);
    return `<li class="place"${ed("places", p.id, p.name)}><span class="ph ${BG[(i + 2) % 6]}" aria-hidden="true">📍${photoTag(p.photo_url, "", p.photo_frame, true)}</span><div class="bd"><h3>${h(p.name)}</h3>
      ${p.area ? `<small>${h(p.area)}</small>` : ""}${p.why ? `<p>${h(p.why)}</p>` : ""}
      ${link ? `<a href="${h(link)}" target="_blank" rel="noopener">${h(t("js.place.website", "Their website"))} <span class="ext" aria-hidden="true">↗</span></a>` : ""}</div></li>`;
  }).join("");
  el.closest("[data-show-when-filled]")?.removeAttribute("hidden");
}

/* ---------- Our day outs (Rescues on Sniffari): her write-up, videos, photos and the places they went ----------
   YouTube videos play on the page, from youtube-nocookie.com, and only once the play button is tapped, so nothing
   from YouTube loads before that. Videos from anywhere else are links to where they were posted. */
const ytId = u => {
  try {
    const x = new URL(u), host = x.hostname.replace(/^(www|m)\./, "");
    const id = host === "youtu.be" ? x.pathname.slice(1) : /(^|\.)youtube\.com$/.test(host) ? (x.searchParams.get("v") || (x.pathname.match(/^\/(?:shorts|live|embed)\/([^/?#]+)/) || [])[1]) : "";
    return /^[\w-]{11}$/.test(id || "") ? id : "";
  } catch { return ""; }
};
// videos in a reader: YouTube ones as a player that loads once tapped, others as links to where they were posted
const videosHTML = (vids, fallback) => `<div class="avids">${vids.map(v => {
  const id = ytId(v.url), title = v.title || fallback, where = platform(v.url);
  return id ? `<div class="yt${/\/shorts\//.test(v.url) ? " tall" : ""}" data-yt="${h(id)}" data-title="${h(title)}"><button type="button" class="yt-play"><span class="yt-icon" aria-hidden="true">▶</span><b>${h(title)}</b><small>${h(t("js.adventure.yt", "Tap to play. It loads from YouTube."))}</small></button></div>`
    : `<a class="btn ghost" href="${h(safeUrl(v.url))}" target="_blank" rel="noopener">${h(v.title || (where ? t("js.video.watch", "Watch on {site}", { site: where }) : t("js.video.watch-it", "Watch the video")))} <span class="ext" aria-hidden="true">↗</span></a>`;
}).join("")}</div>`;
const advDate = a => (a.went_on ? fullDate(a.went_on) : "");
let ADVS = [];
function openAdventure(a) {
  const dlg = $("#adventure");
  if (!dlg || !a) return;
  const raw = (Array.isArray(a.photos) ? a.photos : []).filter(u => photoUrl(u)), photos = raw.map(photoUrl), fr = a.frames || {};
  const vids = (Array.isArray(a.videos) ? a.videos : []).filter(v => v && safeUrl(v.url));
  const places = (Array.isArray(a.businesses) ? a.businesses : []).filter(b => b && b.name);
  $("#aname").textContent = a.title;
  $("#ameta").textContent = [advDate(a), a.dogs, a.partner?.name].filter(Boolean).join(" · ");
  $("#apic").className = "ph " + BG[1];
  $("#apic").innerHTML = "🦮" + photoTag(raw[0], "", fr[raw[0]]);
  const story = String(a.story || "").trim();
  $("#abody").innerHTML = (story ? `<div class="jstory">${blockHTML(story)}</div>` : "")
    + (vids.length ? `<h3 class="jsub">${h(t("js.adventure.videos", "Videos"))}</h3>${videosHTML(vids, a.title)}` : "")
    + (photos.length ? `<h3 class="jsub">${h(t("js.adventure.photos", "Photos"))}</h3><ul class="agal">${photos.map((u, i) => `<li><button type="button" data-photo="${i}" aria-label="${h(t("js.adventure.photo", "Photo {n} of {count}", { n: i + 1, count: photos.length }))}"><img src="${h(u)}" alt=""${frameAttr(fr[raw[i]])} loading="lazy"></button></li>`).join("")}</ul>` : "")
    + (places.length ? `<h3 class="jsub">${h(t("js.adventure.places", "Places we went"))}</h3><ul class="xlinks">${places.map(b => safeUrl(b.url)
      ? `<li><a href="${h(safeUrl(b.url))}" target="_blank" rel="noopener">${h(b.name)} <span class="ext" aria-hidden="true">↗</span></a></li>` : `<li><span>${h(b.name)}</span></li>`).join("")}</ul>` : "");
  dlg.photos = photos;
  $("#alight").hidden = true;
  if (!dlg.open) dlg.showModal ? dlg.showModal() : dlg.setAttribute("open", "");
  $("#abody").scrollTop = 0;
  history.replaceState(null, "", "#day-out-" + a.id);
}
async function renderAdventures(el) {
  try { ADVS = await q("adventures", "select=id,title,went_on,dogs,story,videos,photos,frames,businesses,sort,partner:partners(name)&order=sort.asc,went_on.desc.nullslast,created_at.desc"); } catch { return; }
  if (!ADVS.length) return;
  await wordingReady;
  el.innerHTML = ADVS.map((a, i) => {
    const raw = (Array.isArray(a.photos) ? a.photos : []).filter(u => photoUrl(u)), photos = raw, vids = (Array.isArray(a.videos) ? a.videos : []).filter(v => v && safeUrl(v.url));
    const bits = [photos.length && (photos.length === 1 ? t("js.adventure.one-photo", "1 photo") : t("js.adventure.n-photos", "{n} photos", { n: photos.length })),
      vids.length && (vids.length === 1 ? t("js.adventure.one-video", "1 video") : t("js.adventure.n-videos", "{n} videos", { n: vids.length }))].filter(Boolean);
    return `<li${ed("adventures", a.id, a.title)}><button class="advcard" type="button" aria-haspopup="dialog" data-adv="${h(a.id)}"><span class="ph ${BG[i % 6]}" aria-hidden="true">🦮${photoTag(raw[0], "", (a.frames || {})[raw[0]])}</span>
      <span class="bd"><b>${h(a.title)}</b><small>${h([advDate(a), a.dogs].filter(Boolean).join(" · "))}</small>${bits.length ? `<span>${h(bits.join(" · "))}</span>` : ""}</span></button></li>`;
  }).join("");
  el.closest("[data-show-when-filled]")?.removeAttribute("hidden");
  // a link to one day out (#day-out-…) opens it, on arrival or later
  const fromHash = () => { const m = location.hash.match(/^#day-out-([\w-]+)$/); if (m) openAdventure(ADVS.find(a => a.id === m[1])); };
  fromHash();
  addEventListener("hashchange", fromHash);
}
// A reader (a day out, a Twin Squawk post): YouTube plays once tapped, photos open larger (arrow keys go through them,
// Escape closes the photo first), and closing stops any video and takes the post off the address (away(): the address
// to go back to, or nothing to leave it).
function setupReader(dlg, away) {
  if (!dlg) return;
  const body = $(".jbody", dlg), light = $(".lightbox", dlg), img = $("img", light);
  const show = i => { const n = dlg.photos.length; dlg.at = (i + n) % n; img.src = dlg.photos[dlg.at]; img.alt = dlg.alts?.[dlg.at] || t("js.adventure.photo", "Photo {n} of {count}", { n: dlg.at + 1, count: n }); light.hidden = false; $(".lb-x", light).focus(); };
  const shut = () => { light.hidden = true; img.removeAttribute("src"); };
  dlg.addEventListener("click", e => {
    if (e.target === dlg) return dlg.close();
    const play = e.target.closest(".yt-play");
    if (play) {
      const box = play.parentElement, id = box.dataset.yt;
      box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0" title="${h(box.dataset.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
      return;
    }
    const ph = e.target.closest("[data-photo]");
    if (ph) return show(Number(ph.dataset.photo));
    if (e.target.closest(".lb-x") || e.target === light || e.target === img) return shut();
    if (e.target.closest(".lb-prev")) return show(dlg.at - 1);
    if (e.target.closest(".lb-next")) return show(dlg.at + 1);
  });
  dlg.addEventListener("cancel", e => { if (!light.hidden) { e.preventDefault(); shut(); } });
  dlg.addEventListener("keydown", e => {
    if (light.hidden) return;
    if (e.key === "ArrowLeft") show(dlg.at - 1);
    else if (e.key === "ArrowRight") show(dlg.at + 1);
  });
  $(".jclose", dlg).addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", () => { body.innerHTML = ""; shut(); const back = away(); if (back) history.replaceState(null, "", back); });
}
setupReader($("#adventure"), () => (/^#day-out-/.test(location.hash) ? location.pathname + location.search : ""));
document.addEventListener("click", e => { const b = e.target.closest(".advcard"); if (b) openAdventure(ADVS.find(a => a.id === b.dataset.adv)); });

/* ---------- Twin Squawk: the news page ----------
   Newest first, by when each one went live (a post waiting for its time isn't sent to visitors at all). Each opens in a
   reader at its own address, so it can be shared: its photos open larger, and YouTube videos play there once tapped.
   That address is the post's own page (/twin-squawk/its-name/, with its own link preview) once the site has been built
   with it (S.posts), a few minutes after it goes live; until then, /twin-squawk/#its-name. On a post's own page (S.post)
   it opens straight away. */
let POSTS = [];
const postDate = p => p.publish_at || p.created_at;
const squawkHome = `${S.base || "/"}twin-squawk/`;
const postAddress = p => ((S.posts || []).includes(p.slug) ? `${squawkHome}${p.slug}/` : `${squawkHome}#${p.slug}`);
// a post's words: a blank line starts a new paragraph; a line starting "## " is a heading, with the lines under it as text
const postHTML = s => s.trim().split(/\n\s*\n/).map(b => {
  const [first, ...rest] = b.trim().split("\n"), head = /^##\s/.test(first) ? `<h3 class="sqhead">${h(first.replace(/^##\s+/, ""))}</h3>` : "";
  const text = (head ? rest : [first, ...rest]).join("\n").trim();
  return head + (text ? `<p>${h(text).replace(/\n/g, "<br>")}</p>` : "");
}).join("");
function openArticle(p) {
  const dlg = $("#article");
  if (!dlg || !p) return;
  const pics = (Array.isArray(p.photos) ? p.photos : []).filter(x => x && photoUrl(x.url));
  const vids = (Array.isArray(p.videos) ? p.videos : []).filter(v => v && safeUrl(v.url));
  const links = (Array.isArray(p.links) ? p.links : []).filter(l => l && safeUrl(l.url));
  const cover = photoUrl(p.photo_url), body = String(p.body || "").trim();
  $("#sqname").textContent = p.title;
  $("#sqmeta").textContent = fullDate(postDate(p));
  $("#sqbody").innerHTML = (cover ? `<figure class="sqcover"><img src="${h(cover)}" alt="${h(p.photo_alt || "")}"${frameAttr(p.photo_frame)}></figure>` : "")
    + (p.summary ? `<p class="sqlede">${h(p.summary)}</p>` : "")
    + (body ? `<div class="jstory">${postHTML(body)}</div>` : "")
    + (vids.length ? `<h3 class="jsub">${h(t("js.squawk.videos", "Videos"))}</h3>${videosHTML(vids, p.title)}` : "")
    + (pics.length ? `<h3 class="jsub">${h(t("js.squawk.photos", "Photos"))}</h3><ul class="agal">${pics.map((x, i) => `<li><button type="button" data-photo="${i}" aria-label="${h(x.alt || t("js.adventure.photo", "Photo {n} of {count}", { n: i + 1, count: pics.length }))}"><img src="${h(photoUrl(x.url))}" alt=""${frameAttr(x)} loading="lazy"></button></li>`).join("")}</ul>` : "")
    + (links.length ? `<h3 class="jsub">${h(t("js.squawk.links", "Links"))}</h3><ul class="xlinks">${links.map(l => `<li><a href="${h(safeUrl(l.url))}" target="_blank" rel="noopener">${h(l.label || safeUrl(l.url))} <span class="ext" aria-hidden="true">↗</span></a></li>`).join("")}</ul>` : "")
    + `<div class="btns sqshare"><button type="button" class="btn ghost sm" data-share>${h(t("js.squawk.share", "Share this post"))}</button></div>`;
  dlg.photos = pics.map(x => photoUrl(x.url));
  dlg.alts = pics.map(x => String(x.alt || ""));
  dlg.post = p;
  $("#sqlight").hidden = true;
  if (!dlg.open) dlg.showModal ? dlg.showModal() : dlg.setAttribute("open", "");
  $("#sqbody").scrollTop = 0;
  history.replaceState(null, "", postAddress(p));
}
async function renderArticles(el) {
  try { POSTS = await q("articles", "select=id,slug,title,summary,body,photo_url,photo_frame,photo_alt,photos,videos,links,publish_at,created_at"); } catch { return; }
  POSTS.sort((a, b) => new Date(postDate(b)) - new Date(postDate(a)));
  // a post's own page for a post that has since come down: just the list
  if (S.post && !POSTS.some(p => p.slug === S.post)) history.replaceState(null, "", squawkHome + location.search);
  if (!POSTS.length) return;
  await wordingReady;
  el.innerHTML = POSTS.map((p, i) => `<li${ed("squawk", p.id, p.title)}><a class="sqcard" href="${h(postAddress(p))}" data-post="${h(p.slug)}"><span class="ph ${BG[i % 6]}" aria-hidden="true">🦜${photoTag(p.photo_url, "", p.photo_frame)}</span>
    <span class="bd"><small>${h(fullDate(postDate(p)))}</small><b>${h(p.title)}</b>${p.summary ? `<span>${h(p.summary)}</span>` : ""}<em>${h(t("js.squawk.read", "Read it"))}</em></span></a></li>`).join("");
  $$("[data-articles-empty]").forEach(x => { x.hidden = true; });
  // a link to one post (#its-name, or its own page) opens it, on arrival or later
  const fromHash = () => { let s = ""; try { s = decodeURIComponent(location.hash.slice(1)); } catch {} openArticle(POSTS.find(x => x.slug === s)); };
  if (S.post && !location.hash) openArticle(POSTS.find(x => x.slug === S.post)); else fromHash();
  addEventListener("hashchange", fromHash);
}
setupReader($("#article"), () => squawkHome + location.search);
document.addEventListener("click", async e => {
  const card = e.target.closest(".sqcard");
  if (card && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); return openArticle(POSTS.find(p => p.slug === card.dataset.post)); } // a new tab works normally
  const share = e.target.closest("#article [data-share]");
  if (!share) return;
  const p = $("#article").post, url = location.origin + postAddress(p);
  if (navigator.share) { try { await navigator.share({ title: p.title, url }); } catch {} return; } // cancelled: nothing to do
  try { await navigator.clipboard.writeText(url); share.textContent = t("js.squawk.copied", "Link copied ✓"); } catch { share.textContent = url; }
});

/* ---------- Supporters: Patreon supporters who asked to have their name on the page ---------- */
async function renderSupporters(el) {
  let rows = [];
  try { rows = await q("supporters", "select=id,name,tier&order=sort.asc,name.asc"); } catch { return; }
  if (!rows.length) return;
  await wordingReady;
  el.innerHTML = rows.map(r => `<li${ed("supporters", r.id, r.name)}><b>${h(r.name)}</b>${r.tier ? `<small>${h(r.tier)}</small>` : ""}</li>`).join("");
  el.hidden = false;
  $$("[data-supporters-empty]").forEach(x => { x.hidden = true; });
}

/* ---------- Fan Art: the art Taea has approved, each credited as its artist asked, and the form for sending art ---------- */
async function renderFanart(el) {
  let rows = [];
  try { rows = (await q("fanart", "select=id,title,credit,credit_url,photo_url,photo_alt,w,h&order=sort.asc,created_at.desc")).filter(r => photoUrl(r.photo_url)); } catch { return; }
  if (!rows.length) return;
  await wordingReady;
  const altOf = r => r.photo_alt || r.title || t("js.fanart.alt", "Fan art by {name}", { name: r.credit });
  el.innerHTML = rows.map((r, i) => {
    const link = safeUrl(r.credit_url), who = link ? `<a href="${h(link)}" target="_blank" rel="noopener nofollow ugc">${h(r.credit)}</a>` : h(r.credit);
    const size = r.w > 0 && r.h > 0 ? ` width="${h(r.w)}" height="${h(r.h)}"` : "";
    return `<li class="fa"${ed("fanart", r.id, r.title || r.credit)}><button type="button" class="fa-open" data-fa="${i}"><img src="${h(photoUrl(r.photo_url))}" alt="${h(altOf(r))}"${size} loading="lazy"></button>
      <p>${r.title ? `<b>${h(r.title)}</b>` : ""}<span>${h(t("js.fanart.by", "by {name}")).replace("{name}", who)}</span></p></li>`;
  }).join("");
  el.hidden = false;
  $$("[data-fanart-empty]").forEach(x => { x.hidden = true; });
  el.addEventListener("click", e => {
    const b = e.target.closest(".fa-open");
    if (!b || document.body.classList.contains("penmode")) return;
    openPhotos(rows.map(r => ({ src: photoUrl(r.photo_url), alt: altOf(r) })), Number(b.dataset.fa));
  });
}

// The art is redrawn here before it's sent: a JPEG of at most 2000 pixels a side, which carries only the picture,
// never the location, camera or date hidden in a photo. Transparent parts come out white.
async function shrinkArt(file, notImage) {
  if (file.type && !file.type.startsWith("image/")) throw new Error(notImage?.() || t("js.fanart.not-image", "That file isn't a picture. Try a photo or a scan of your art."));
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error(t("js.fanart.cant-open", "That picture can't be opened here. Try a JPEG or PNG, or a screenshot of it.")); }
    const MAX = 2000, s = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * s));
    c.height = Math.max(1, Math.round(img.naturalHeight * s));
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error(t("js.fanart.cant-open", "That picture can't be opened here. Try a JPEG or PNG, or a screenshot of it.")))), "image/jpeg", 0.86));
    return { blob, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}
// A form that sends a picture (the Fan Art, Send a Photo and A Place for the Lost pages): the picture is redrawn and previewed as soon
// as it's picked, then sent with the form's other fields to an Edge Function. o: { endpoint, fields, thanks, msgs, failed,
// notImage } (msgs: what to say for each error the function can answer with; notImage: for a file that isn't a picture).
function setupSendForm(form, o) {
  const file = form.elements.image, prev = $(".fa-preview", form), msg = $(".formmsg", form), btn = $("button[type=submit]", form);
  let ready = null, shown = "";
  const say = (text, bad) => { msg.className = "formmsg" + (bad ? " is-err" : text ? " is-ok" : ""); msg.textContent = text; };
  const clearPreview = () => { prev.hidden = true; if (shown) URL.revokeObjectURL(shown); shown = ""; $("img", prev).removeAttribute("src"); };
  const prepare = async () => {
    ready = null; clearPreview();
    const f = file.files[0];
    if (!f) return null;
    ready = await shrinkArt(f, o.notImage);
    $("img", prev).src = shown = URL.createObjectURL(ready.blob);
    prev.hidden = false;
    return ready;
  };
  file.addEventListener("change", () => { say(""); prepare().catch(err => { say(err.message, true); file.value = ""; }); });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(form);
    if (fd.get("website")) { form.reset(); clearPreview(); return say(o.thanks()); } // bot trap
    btn.disabled = true; say(t("js.form.sending", "Sending…"));
    try {
      let art = ready;
      try { art ||= await prepare(); } catch (err) { throw Object.assign(new Error("image"), { shown: err.message }); }
      if (!art) throw new Error("pick");
      const out = new FormData();
      for (const k of [...o.fields, "website"]) out.append(k, String(fd.get(k) || ""));
      out.append("w", String(art.w)); out.append("h", String(art.h));
      out.append("image", art.blob, "photo.jpg");
      let r;
      try { r = await fetch(`${S.supabaseUrl}/functions/v1/${o.endpoint}`, { method: "POST", body: out }); } catch { throw new Error("fail"); }
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "fail");
      form.reset(); ready = null; clearPreview();
      say(o.thanks());
    } catch (err) {
      say(err.shown || o.msgs()[err.message] || o.failed(), true);
    } finally { btn.disabled = false; }
  });
}
const PICTURE_MSGS = () => ({
  email: t("js.form.email", "That email address doesn't look right. Please check it."),
  big: t("js.fanart.big", "That picture is too big to send. Try a smaller photo of it."),
  image: t("js.fanart.cant-open", "That picture can't be opened here. Try a JPEG or PNG, or a screenshot of it."),
});
function setupFanartForm(form) {
  setupSendForm(form, {
    endpoint: "submit-fanart", fields: ["credit", "title", "link", "note", "email", "made", "ok", "age"],
    thanks: () => t("js.fanart.thanks", "Thank you! Your art reached {name}. If it's shared, here or in a video or post, it'll be credited the way you asked.", { name: WHO }),
    msgs: () => ({ ...PICTURE_MSGS(),
      pick: t("js.fanart.pick", "Pick your art first."),
      slow: t("js.fanart.slow", "That's a lot of art from this email today. Please try again tomorrow."),
      link: t("js.fanart.link", "That link doesn't look right. It should start with https://") }),
    failed: () => t("js.fanart.failed", "Couldn't send right now. Please try again, or send it to {name} on TikTok or Instagram.", { name: WHO }),
  });
}

/* ---------- A Place for the Lost: a memorial wall ----------
   Taea's own animals at the top, beside her words, then the ones visitors sent that she approved: each a scrapbook
   card with a photo, their name and their story. Tapping "Read more" opens one with the words visitors left for them
   (only words she approved) and a form to leave a few words, which wait unseen until she approves them. The form
   lower down sends a memorial to submit-memorial, where it waits the same way. Then grief support links and books for
   children, each shown only once she's ticked it. Nothing on the page counts or ranks anything. */
const LOST_HASH = /^#m-([0-9a-f-]{36})$/;
async function renderLost() {
  const oursEl = $("[data-lost-ours]"), wallEl = $("[data-lost-wall]"), dlg = $("#lost-dlg");
  const [mem, words, links] = await Promise.all([
    q("memorials", "select=id,name,story,photo_url,photo_alt,w,h,ours&order=sort.asc,created_at.desc").catch(() => null),
    q("memorial_comments", "select=id,memorial_id,name,body&order=created_at.asc").catch(() => []),
    q("memorial_links", "select=id,kind,title,by,url,phone,note,photo_url,photo_alt&order=sort.asc,created_at.asc").catch(() => []),
  ]);
  await wordingReady;
  const rows = (mem || []).filter(r => photoUrl(r.photo_url)), byId = new Map(rows.map(r => [r.id, r]));
  const altOf = r => r.photo_alt || t("js.lost.alt", "A photo of {name}", { name: r.name });
  const card = r => {
    const size = r.w > 0 && r.h > 0 ? ` width="${h(r.w)}" height="${h(r.h)}"` : "";
    return `<li class="lost-card" id="m-${h(r.id)}"${ed("memorials", r.id, r.name)}>
      <figure class="lost-photo"><img src="${h(photoUrl(r.photo_url))}" alt="${h(altOf(r))}"${size} loading="lazy"></figure>
      <h3 class="lost-name">${h(r.name)}</h3>${r.story ? `<p class="lost-story">${h(r.story)}</p>` : ""}
      <button type="button" class="lost-open" data-lost="${h(r.id)}">${h(t("js.lost.open", "Read more, or leave a few words"))}<span class="sr"> (${h(r.name)})</span></button></li>`;
  };
  const ours = rows.filter(r => r.ours), wall = rows.filter(r => !r.ours);
  if (oursEl && ours.length) { oursEl.innerHTML = ours.map(card).join(""); oursEl.hidden = false; }
  if (wallEl && wall.length) { wallEl.innerHTML = wall.map(card).join(""); wallEl.hidden = false; }
  $$("[data-lost-empty]").forEach(x => { x.hidden = mem === null || wall.length > 0; }); // never "no one yet" when it just didn't load

  // grief support and books, in the order she set
  const tel = p => String(p).replace(/[^\d+]/g, "");
  const grief = links.filter(l => l.kind === "grief"), books = links.filter(l => l.kind === "book");
  $$('[data-lost-links="grief"]').forEach(el => {
    if (!grief.length) return;
    el.innerHTML = grief.map(l => {
      const url = safeUrl(l.url);
      return `<li class="lost-link"${ed("lostlinks", l.id, l.title)}><b>${url ? `<a href="${h(url)}" target="_blank" rel="noopener">${h(l.title)}</a>` : h(l.title)}</b>${l.by ? `<small>${h(l.by)}</small>` : ""}
        ${l.phone && tel(l.phone).length >= 7 ? `<a class="lost-phone" href="tel:${h(tel(l.phone))}">${h(l.phone)}</a>` : l.phone ? `<span class="lost-phone">${h(l.phone)}</span>` : ""}${l.note ? `<p>${h(l.note)}</p>` : ""}</li>`;
    }).join("");
    el.hidden = false;
  });
  $$('[data-lost-links="book"]').forEach(el => {
    if (!books.length) return;
    el.innerHTML = books.map(l => {
      const url = safeUrl(l.url), cover = photoUrl(l.photo_url);
      return `<li class="lost-book"${ed("lostlinks", l.id, l.title)}>${cover ? `<img src="${h(cover)}" alt="${h(l.photo_alt || t("js.lost.cover", "The cover of {title}", { title: l.title }))}" loading="lazy">` : `<span class="lost-book-blank" aria-hidden="true">📖</span>`}
        <div><b>${h(l.title)}</b>${l.by ? `<small>${h(t("js.lost.book-by", "by {name}", { name: l.by }))}</small>` : ""}${l.note ? `<p>${h(l.note)}</p>` : ""}${url ? `<a href="${h(url)}" target="_blank" rel="noopener">${h(t("js.lost.book-link", "About this book"))}</a>` : ""}</div></li>`;
    }).join("");
    $$("[data-lost-books],[data-lost-books-link]").forEach(x => { x.hidden = false; });
  });

  if (!dlg) return;
  const form = $("form[data-lost-say]", dlg), msg = $(".formmsg", form), btn = $("button[type=submit]", form);
  const say = (text, bad) => { msg.className = "formmsg" + (bad ? " is-err" : text ? " is-ok" : ""); msg.textContent = text; };
  const open = id => {
    const r = byId.get(id);
    if (!r) return;
    dlg.dataset.id = id;
    const img = $(".lost-photo img", dlg);
    img.src = photoUrl(r.photo_url); img.alt = altOf(r);
    $("#lost-dlg-name").textContent = r.name;
    $(".lost-full", dlg).innerHTML = r.story ? blockHTML(r.story) : "";
    const theirs = words.filter(w => w.memorial_id === id);
    $(".lost-words", dlg).innerHTML = theirs.map(w => `<li><p>${blockHTML(w.body, true)}</p>${w.name ? `<small>${h(w.name)}</small>` : ""}</li>`).join("");
    $(".lost-words-wrap", dlg).hidden = !theirs.length;
    form.reset(); say("");
    $(".lost-dlg-body", dlg).scrollTop = 0;
    if (!dlg.open) dlg.showModal ? dlg.showModal() : dlg.setAttribute("open", "");
    history.replaceState(null, "", `#m-${id}`);
  };
  document.addEventListener("click", e => {
    const b = e.target.closest(".lost-open");
    if (b && !document.body.classList.contains("penmode")) open(b.dataset.lost);
  });
  $(".jclose", dlg).addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => {
    if (LOST_HASH.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
    $(`[data-lost="${CSS.escape(dlg.dataset.id || "")}"]`)?.focus();
  });
  const fromHash = () => { const m = location.hash.match(LOST_HASH); if (m && byId.has(m[1])) open(m[1]); };
  addEventListener("hashchange", fromHash);
  fromHash();

  // a few words for them: they wait, unseen, until Taea approves them
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(form), val = k => String(fd.get(k) || "").trim() || null;
    const thanks = () => t("js.lost.said", "Thank you. Your words were received, and they're waiting for approval.");
    if (fd.get("website")) { form.reset(); return say(thanks()); } // bot trap
    if (!val("body")) return say(t("js.lost.say-empty", "Write a few words first."), true);
    btn.disabled = true; say(t("js.form.sending", "Sending…"));
    try {
      let r;
      try {
        r = await fetch(`${S.supabaseUrl}/rest/v1/rpc/submit_memorial_comment`, {
          method: "POST", headers: { apikey: S.supabaseKey, "Content-Type": "application/json" },
          body: JSON.stringify({ p_memorial: dlg.dataset.id, p_body: val("body"), p_name: val("name") }),
        });
      } catch { throw new Error("fail"); }
      if (!r.ok) throw new Error(/slow down/.test(await r.text()) ? "slow" : "fail");
      form.reset();
      say(thanks());
    } catch (err) {
      say(err.message === "slow" ? t("js.lost.say-slow", "A lot of words have been left in the last hour. Please try again a little later.")
        : t("js.lost.say-failed", "Couldn't send right now. Please try again."), true);
    } finally { btn.disabled = false; }
  });
}
function setupLostForm(form) {
  setupSendForm(form, {
    endpoint: "submit-memorial", fields: ["name", "story", "email", "ok", "age"],
    notImage: () => t("js.lost.not-image", "That file isn't a picture. Try a photo of them."),
    thanks: () => t("js.lost.thanks", "Thank you. Your memorial was received, and it's waiting for approval."),
    msgs: () => ({ ...PICTURE_MSGS(),
      pick: t("js.lost.pick", "Pick a photo of them first."),
      fields: t("js.lost.fields", "Please add their name and their story."),
      slow: t("js.lost.slow", "A lot of memorials have been sent for now. Please try again later.") }),
    failed: () => t("js.lost.failed", "Couldn't send right now. Please try again."),
  });
}

/* ---------- Send a Photo: photos for the Matching game ----------
   The page lists the behaviors still needing a photo (game_photo_wishlist: the pairs Taea marked "Ask for photos of
   this" that have none yet), and its form sends a photo to submit-game-photo. Sent photos stay private: they never
   show on the site unless Taea adds one to a pair herself. While the list loads the page says so; if it can't load,
   it says that (never "I have photos for everything", which is only for a list that really is empty). */
async function renderGamePhotoWishlist(el) {
  const say = which => ["loading", "failed", "empty"].forEach(k => $$(`[data-gamephoto-wishlist-${k}]`).forEach(x => { x.hidden = k !== which; }));
  let rows = null;
  try {
    const r = await fetch(`${S.supabaseUrl}/rest/v1/rpc/game_photo_wishlist`, { method: "POST", headers: { apikey: S.supabaseKey, "Content-Type": "application/json" }, body: "{}" });
    if (!r.ok) throw new Error(r.status);
    rows = await r.json();
  } catch {}
  if (!Array.isArray(rows)) return say("failed");
  if (!rows.length) return say("empty");
  await wordingReady;
  say("");
  el.innerHTML = rows.map(p => `<li><b>${h(p.title)}</b>${p.species ? `<small>${h(p.species)}</small>` : ""}${p.tile ? `<span>${h(p.tile)}</span>` : ""}
    <button type="button" class="linkbtn" data-pick="${h(p.id)}">${h(t("js.gamephoto.send-one", "I have one of these"))}</button></li>`).join("");
  el.hidden = false;
  $$("select[data-gamephoto-pairs]").forEach(sel => {
    sel.insertAdjacentHTML("afterbegin", rows.map(p => `<option value="${h(p.id)}">${h(p.title)}${p.species ? ` (${h(p.species)})` : ""}</option>`).join(""));
    sel.selectedIndex = 0;
  });
  el.addEventListener("click", e => {
    const b = e.target.closest("[data-pick]");
    if (!b) return;
    const sel = $("select[data-gamephoto-pairs]");
    if (sel) { sel.value = b.dataset.pick; sel.closest("form").scrollIntoView({ behavior: "smooth", block: "start" }); }
  });
}
// the thank-you list: names people asked to be credited as, for photos that are in the game now (switched on, with a
// photo). Taea types each name into the pair herself, so nothing shows that she didn't put there.
async function renderGamePhotoThanks(el) {
  let rows = [];
  try { rows = await q("match_pairs", "select=id,title,photo_credit&photo_credit=not.is.null&photo_url=not.is.null&order=level.asc,sort.asc"); } catch { return; }
  rows = rows.filter(r => String(r.photo_credit || "").trim());
  if (!rows.length) return;
  await wordingReady;
  el.innerHTML = rows.map(r => `<li${ed("pairs", r.id, r.title)}><b>${h(r.photo_credit)}</b><small>${h(r.title)}</small></li>`).join("");
  el.closest("[data-show-when-filled]")?.removeAttribute("hidden");
}
/* ---------- "Checked by" ----------
   Under a part of a page (data-checked-by="aga", the whole Alliance page): the people or businesses who checked it for
   Taea (checked_by), each linked to them where there's a link, and what they checked if she said. Hidden until there's
   one. The games show their own under each game's card (games.js). */
async function renderCheckedBy(el) {
  let rows = [];
  try { rows = await q("checked_by", `select=id,name,link_url,note&place=eq.${encodeURIComponent(el.dataset.checkedBy)}&order=sort.asc,name.asc`); } catch { return; }
  rows = rows.filter(r => String(r.name || "").trim());
  if (!rows.length) return;
  await wordingReady;
  const names = rows.map(r => { const u = safeUrl(r.link_url || ""), n = u ? `<a href="${h(u)}" rel="noopener" target="_blank">${h(r.name)}</a>` : h(r.name);
    return `<span${ed("checks", r.id, r.name)}>${n}${r.note ? ` (${h(r.note)})` : ""}</span>`; });
  const and = h(t("js.checked.and", "and")), list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;
  el.innerHTML = `<span aria-hidden="true">✔</span> ${h(t("js.checked.by", "Checked by {names}")).replace("{names}", () => list)}`;
  el.hidden = false;
}
function setupGamePhotoForm(form) {
  setupSendForm(form, {
    endpoint: "submit-game-photo", fields: ["pair", "note", "credit", "email", "mine", "ok", "age"],
    thanks: () => t("js.gamephoto.thanks", "Thank you! Your photo reached {name}. If it's used in the game, it'll have arrows drawn on it to point out what the animal is saying.", { name: WHO }),
    msgs: () => ({ ...PICTURE_MSGS(),
      pick: t("js.gamephoto.pick", "Pick your photo first."),
      slow: t("js.gamephoto.slow", "That's a lot of photos from this email today. Please try again tomorrow."),
      pair: t("js.gamephoto.pair", "That one isn't on the list any more. Pick another, or choose Something else.") }),
    failed: () => t("js.gamephoto.failed", "Couldn't send right now. Please try again in a little while."),
  });
}

/* ---------- visitor counts ---------- */
// One count per page view, kept in the site's own database (count_view): just the page, the day and where
// the visit came from (TikTok, Google, ...). No cookies, and nothing about the visitor is stored or sent.
// Skipped for bots, and on devices signed in to the edit page or set not to count.
const SOURCE_OF = [[/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "facebook"], [/(^|\.)(messenger\.com|m\.me)$/, "messenger"],
  [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)threads\.(net|com)$/, "threads"], [/(^|\.)meta\.ai$/, "meta-ai"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/^mail\.google\.com$/, "gmail"], [/^gemini\.google\.com$/, "gemini"], [/(^|\.)google\.[a-z.]+$/, "google"], [/(^|\.)bing\.com$/, "bing"], [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)yahoo\.com$/, "yahoo"], [/^search\.brave\.com$/, "brave"], [/(^|\.)(t\.co|x\.com|twitter\.com)$/, "x"], [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)pinterest\.[a-z.]+$/, "pinterest"], [/(^|\.)linktr\.ee$/, "linktree"], [/(^|\.)snapchat\.com$/, "snapchat"], [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/(^|\.)(discord\.com|discordapp\.com)$/, "discord"], [/(^|\.)(t\.me|telegram\.org)$/, "telegram"], [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/^outlook\.(live|office|office365)\.com$/, "outlook"], [/(^|\.)bsky\.app$/, "bluesky"], [/(^|\.)nextdoor\.com$/, "nextdoor"],
  [/(^|\.)(chatgpt\.com|chat\.openai\.com)$/, "chatgpt"], [/(^|\.)perplexity\.ai$/, "perplexity"], [/^copilot\.microsoft\.com$/, "copilot"]];
// A link opened inside an app's own browser (TikTok, Instagram, Facebook...) usually comes with no "came from", but the
// app adds its name to the browser's description of itself. Only the app's name is sent, never the description.
const APP_OF = [[/musical_ly|BytedanceWebview|\bTikTok\b|\btrill_/i, "tiktok"], [/\bInstagram\b/, "instagram"],
  [/MessengerForiOS|FBAN\/Messenger|\bOrca-Android\b/, "messenger"], [/\bFBAN\/|\bFBAV\/|\bFB_IAB\b|\bFBIOS\b/, "facebook"],
  [/\bSnapchat\b/, "snapchat"], [/\bPinterest\b/, "pinterest"], [/\bLinkedInApp\b/, "linkedin"], [/\bGSA\/\d/, "google"]];
// On Android, an app that opens a link in the phone's browser passes its own name (android-app://com.whatsapp/).
const ANDROID_APP = { "com.zhiliaoapp.musically": "tiktok", "com.ss.android.ugc.trill": "tiktok", "com.ss.android.ugc.aweme": "tiktok",
  "com.instagram.android": "instagram", "com.instagram.barcelona": "threads", "com.facebook.katana": "facebook", "com.facebook.lite": "facebook",
  "com.facebook.orca": "messenger", "com.facebook.mlite": "messenger", "com.google.android.gm": "gmail", "com.microsoft.office.outlook": "outlook",
  "com.whatsapp": "whatsapp", "com.whatsapp.w4b": "whatsapp", "com.discord": "discord", "org.telegram.messenger": "telegram",
  "com.snapchat.android": "snapchat", "com.reddit.frontpage": "reddit", "com.pinterest": "pinterest", "com.twitter.android": "x",
  "com.linkedin.android": "linkedin", "com.google.android.youtube": "youtube", "com.google.android.googlequicksearchbox": "google",
  "com.google.android.apps.messaging": "texts", "com.samsung.android.messaging": "texts", "xyz.blueskyweb.app": "bluesky", "com.nextdoor": "nextdoor" };
function countView() {
  try { if (localStorage.getItem("tt-editor-session") || localStorage.getItem("tt-no-count")) return; } catch {}
  if (!S.page || navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(navigator.userAgent)) return;
  // ?from=tiktok on a link (like the one in her bio) says where the visit came from; it's taken off the address after
  const url = new URL(location.href), tag = url.searchParams.get("from") || url.searchParams.get("utm_source");
  let source = tag ? tag.toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 40) : "";
  if (tag !== null) {
    url.searchParams.delete("from"); url.searchParams.delete("utm_source");
    try { history.replaceState(history.state, "", url.pathname + url.search + url.hash); } catch {}
  }
  if (!source) {
    let ref = "", app = "";
    try {
      const r = document.referrer ? new URL(document.referrer) : null;
      if (r?.protocol === "android-app:") app = r.hostname.toLowerCase(); else if (r) ref = r.hostname.replace(/^www\./, "");
    } catch {}
    if (ref === location.hostname.replace(/^www\./, "")) source = ""; // moving around the site: a page view, not a new visit
    else if (ref) source = (SOURCE_OF.find(([re]) => re.test(ref)) || [, ref])[1];
    else if (app) source = (ANDROID_APP[app] || app).slice(0, 40);
    else source = (APP_OF.find(([re]) => re.test(navigator.userAgent)) || [, "direct"])[1];
  }
  fetch(`${S.supabaseUrl}/rest/v1/rpc/count_view`, {
    method: "POST", keepalive: true,
    headers: { apikey: S.supabaseKey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_path: S.page, p_source: source || null, ...(missedPath() ? { p_missed: missedPath() } : {}) }),
  }).catch(() => {});
}
// On the "Page not found" page, the address that was tried, so a link people keep getting wrong can be spotted:
// just the page part (like /happy-tails), never anything after a ? or #.
function missedPath() {
  if (S.page !== "/404") return "";
  let p = location.pathname;
  try { p = decodeURIComponent(p); } catch {}
  const base = S.base || "/";
  if (p.startsWith(base)) p = "/" + p.slice(base.length);
  p = p.replace(/[^A-Za-z0-9/._-]+/g, "-").replace(/\/{2,}/g, "/").slice(0, 101);
  return /^\/404(\.html)?$/.test(p) ? "" : p;
}

/* ---------- photos added to the pages (edit page → Photos on the pages) ----------
   The page is built with the photos saved at the time (site/photospots.mjs, site/assets/pagephotos.js). If any have
   been added, changed or taken away since, the built ones are undone and the saved ones put in here. */
const PPH = window.PagePhotos;
async function renderPagePhotos() {
  if (!PPH || !S.scope) return;
  let rows;
  try { rows = await q("page_photos", `select=id,page,spot,layout,shape,photos,caption,updated_at&page=eq.${encodeURIComponent(S.scope)}&order=sort.asc,created_at.asc`); } catch { return; }
  if (PPH.stamp(rows) === (S.pp || "")) return; // built with these already
  // back to the page as it was built without photos...
  $$("[data-pp-side]").forEach(w => w.replaceWith(...(w.querySelector(":scope > .pp-side-text")?.childNodes || [])));
  $$("figure[data-pp]").forEach(f => f.remove());
  $$("[data-pp-hid]").forEach(el => { el.hidden = false; el.removeAttribute("data-pp-hid"); });
  $$("[data-pp-swap]:not(img)").forEach(li => { // the photo wall, and empty photo frames
    li.removeAttribute("data-pp-swap");
    if (li.dataset.img === undefined) { $("img[data-pp-add]", li)?.remove(); return; }
    let o = {};
    try { o = JSON.parse(li.dataset.ppOrig); } catch {}
    setWallPhoto(li, o.img || "", null);
    li.removeAttribute("data-pp-orig");
  });
  $$("img[data-pp-swap]").forEach(img => {
    let o = {};
    try { o = JSON.parse(img.dataset.ppOrig); } catch {}
    for (const [a, k] of [["src", "src"], ["alt", "alt"], ["style", "s"], ["data-t-alt", "t"], ["data-t-orig", "o"]]) o[k] == null ? img.removeAttribute(a) : img.setAttribute(a, o[k]);
    img.removeAttribute("data-pp-swap"); img.removeAttribute("data-pp-orig");
  });
  // ...then what's saved now
  const { spots, swaps } = PPH.plan(rows);
  const make = html => { const tp = document.createElement("template"); tp.innerHTML = html; return tp.content.firstElementChild; };
  for (const [spot, list] of spots) {
    const [pos, k] = spot.split(":"), el = $(`[data-b="${CSS.escape(k)}"]`);
    if (!el) continue;
    let box = el.parentNode;
    const mark = pos === "before" ? el : el.nextSibling; // photos go in just before this (null: at the end)
    for (const row of list) {
      const html = PPH.figure(row, S.base);
      if (!html) continue;
      if (!PPH.side(row)) { box.insertBefore(make(html), mark); continue; }
      // beside the text: in two columns with the part below the spot (and the text under it, if that part is a
      // heading), or the part above it at the end of a section or box
      const wrap = make(PPH.sideOpen(row) + PPH.TEXT_OPEN + "</div></div>"), text = wrap.firstElementChild;
      if (pos === "before") {
        const group = [el];
        while (PPH.leadIn(group.at(-1).tagName, group.at(-1).className) && group.at(-1).nextElementSibling) group.push(group.at(-1).nextElementSibling);
        box.insertBefore(wrap, el);
        text.append(...group);
        wrap.prepend(make(html));
        box = text; // more photos at this spot go above the part, beside this one
      } else {
        const group = [];
        for (let n = el; n && n !== mark; n = n.nextSibling) group.push(n);
        box.insertBefore(wrap, mark);
        text.append(...group);
        wrap.append(make(html));
      }
    }
  }
  for (const [k, row] of swaps) {
    const img = $(`[data-pi="${CSS.escape(k)}"]`), to = PPH.swap(row, S.base);
    if (!img) continue;
    if (img.tagName !== "IMG" && img.dataset.img === undefined) { // an empty photo frame (a card's emoji): the photo goes in it
      if (!to) continue; // nothing there to hide
      const css = PPH.swapCSS(to);
      img.insertAdjacentHTML("beforeend", `<img src="${h(to.src)}" alt="${h(to.alt)}"${css ? ` style="${h(css)}"` : ""} data-pp-add>`);
      img.dataset.ppSwap = row.id;
      continue;
    }
    if (img.tagName !== "IMG") { // the photo wall
      img.dataset.ppOrig = JSON.stringify({ img: img.dataset.img || "" });
      setWallPhoto(img, to ? to.url : "", to?.frame);
      img.dataset.ppSwap = row.id;
      continue;
    }
    if (!to) { // hidden: the whole frame when the photo is all that's in it
      const box = img.parentElement, only = /^(FIGURE|LI)$/.test(box.tagName) && box.children.length === 1 ? box : img;
      only.hidden = true; only.dataset.ppHid = row.id;
      continue;
    }
    // it keeps the old photo's size (so its shape), and is framed in it
    const was = a => img.getAttribute(a) ?? undefined;
    img.dataset.ppOrig = JSON.stringify({ src: was("src"), alt: was("alt"), s: was("style"), t: was("data-t-alt"), o: was("data-t-orig") });
    img.removeAttribute("data-t-alt"); img.removeAttribute("data-t-orig");
    img.src = to.src; img.alt = to.alt;
    const css = PPH.swapCSS(to, Number(was("width")), Number(was("height")));
    if (css) img.setAttribute("style", css); else img.removeAttribute("style");
    img.dataset.ppSwap = row.id;
  }
}
const photosReady = renderPagePhotos();

/* ---------- sections added to the pages (edit page → Sections) ----------
   The page is built with the sections saved at the time (site/sectionspots.mjs, site/assets/pagesections.js). If any
   have been added, changed or taken away since, the built ones come out and the saved ones go in here, each just below
   the part of the page it was added under (data-sec). */
const PSH = window.PageSections;
async function renderPageSections() {
  if (!PSH || !S.scope || S.scope === "404") return;
  let rows;
  try { rows = await q("page_sections", `select=${PSH.COLUMNS}&page=eq.${encodeURIComponent(S.scope)}&order=sort.asc,created_at.asc`); } catch { return; }
  if (PSH.stamp(rows) === (S.ps || "")) return; // built with these already
  $$("section[data-ps]").forEach(el => el.remove());
  const home = new URL(S.base || "/", location.href).href;
  for (const [k, list] of PSH.plan(rows)) {
    const el = $(`[data-sec="${CSS.escape(k)}"]`);
    if (el) el.insertAdjacentHTML("afterend", list.map(r => PSH.html(r, S.base, home)).join(""));
  }
}
const sectionsReady = renderPageSections();

// a row of photos: tap one to see it bigger, then step through them
let ppLight;
function openPhotos(list, at) {
  if (!ppLight) {
    document.body.insertAdjacentHTML("beforeend", `<dialog class="pplight"><img alt="">
      <button class="lb-btn lb-x" type="button" aria-label="${h(t("js.photo.close", "Close the photo"))}">✕</button>
      <button class="lb-btn lb-prev" type="button" aria-label="${h(t("js.photo.prev", "Previous photo"))}">‹</button>
      <button class="lb-btn lb-next" type="button" aria-label="${h(t("js.photo.next", "Next photo"))}">›</button></dialog>`);
    ppLight = document.body.lastElementChild;
    const step = d => show(ppLight.at + d);
    ppLight.addEventListener("click", e => {
      if (e.target.closest(".lb-prev")) return step(-1);
      if (e.target.closest(".lb-next")) return step(1);
      ppLight.close(); // the close button, the photo or the dark around it
    });
    ppLight.addEventListener("keydown", e => { if (e.key === "ArrowLeft") step(-1); else if (e.key === "ArrowRight") step(1); });
    ppLight.addEventListener("close", () => { $("img", ppLight).removeAttribute("src"); ppLight.back?.focus(); });
  }
  const show = i => {
    const n = ppLight.list.length; ppLight.at = (i + n) % n;
    const img = $("img", ppLight), p = ppLight.list[ppLight.at];
    img.src = p.src; img.alt = p.alt || t("js.photo.n-of", "Photo {n} of {count}", { n: ppLight.at + 1, count: n });
  };
  ppLight.list = list; ppLight.back = document.activeElement;
  $$(".lb-prev, .lb-next", ppLight).forEach(b => { b.hidden = list.length < 2; });
  show(at);
  ppLight.showModal();
  $(".lb-x", ppLight).focus();
}
document.addEventListener("click", e => {
  const b = e.target.closest("figure[data-pp] [data-pp-open]");
  if (!b || document.body.classList.contains("ppmode")) return;
  const imgs = $$("img", b.closest("figure"));
  openPhotos(imgs.map(i => ({ src: i.dataset.full || i.currentSrc || i.src, alt: i.alt })), imgs.indexOf($("img", b))); // the full photo, not a tile's small copy
});

/* ---------- for signed-in editors: one Edit button ----------
   It opens a short menu for this page: a pencil on each thing on it (which opens that one on the edit page, and comes
   back here to it after saving), photos ("+ Add a photo here" at every spot a photo can go, and a link on each photo
   to change it), sections ("+ Add a section here" below the top of the page and below each section, and a link on each
   added section to change it), the page's wording, and the editor's lists that feed this page. While pencils, photo
   or section links are showing, the button says Done; they stay on when coming back from the edit page. */
const EDIT_LISTS = { squawk: "Twin Squawk posts", animals: "Animals", goals: "Shelter goals", partners: "Rescues and shelters", events: "Events",
  collabs: "Working together", fosters: "Foster programs", sniffari: "Sniffari programs", adventures: "Our day outs", videos: "Day-out videos",
  places: "Dog-friendly places", help: "Help listings", supporters: "Supporters", fanart: "Fan art",
  situations: "Go on Green situations", scenarios: "What Would You Do? scenarios", pairs: "Matching pairs", questions: "Game questions", gameart: "Game pictures", checks: "Checked by",
  memorials: "A Place for the Lost", lostlinks: "Grief links and books" };
// the lists each page shows, so the menu offers them even while the page has none yet
const PAGE_LISTS = { home: ["animals", "goals"], animals: ["animals"], stories: ["animals"], "willow-woods": ["animals", "goals", "events", "collabs"],
  rescues: ["partners", "animals", "events", "collabs"], "shelter-goals": ["goals"], sniffari: ["sniffari", "adventures", "videos", "places"],
  foster: ["fosters"], help: ["help"], "care-for-yourself": ["help"], wildlife: ["help"], "twin-squawk": ["squawk"],
  supporters: ["supporters"], "fan-art": ["fanart"], "animal-guardian-alliance": ["situations", "scenarios", "questions", "gameart", "checks", "pairs"], "send-a-photo": ["pairs"],
  "a-place-for-the-lost": ["memorials", "lostlinks"] };
let editor = false;
try { editor = !!localStorage.getItem("tt-editor-session"); } catch {}
if (editor && S.scope) {
  const spotsHere = S.scope !== "404" && !!$("[data-b]"), slotsHere = S.scope !== "404" && !!$("[data-sec]"), lists = PAGE_LISTS[S.scope] || [], E = `${h(S.base)}edit/`;
  document.body.insertAdjacentHTML("beforeend", `<div class="editfabs"><div class="editmenu" id="editmenu" hidden>
    <p class="em-h">This page</p>
    ${lists.length ? `<button type="button" data-pens>✎ Edit things on this page</button>` : ""}
    ${spotsHere ? `<button type="button" data-ppmode>📷 Photos on this page</button>` : ""}
    ${slotsHere ? `<button type="button" data-secmode>＋ Sections on this page</button>` : ""}
    <a href="${E}#/text/${h(S.scope)}">✏️ Wording on this page</a>
    ${lists.length ? `<p class="em-h">Add or find</p>${lists.map(k => `<a href="${E}#/${k}">${h(EDIT_LISTS[k])}</a>`).join("")}` : ""}
    <a class="em-all" href="${E}">Open the editor</a></div>
    <button class="editfab" type="button" data-editfab aria-expanded="false" aria-controls="editmenu">✎ Edit</button></div>`);
  const fab = $("[data-editfab]"), menu = $("#editmenu");
  const remember = (k, on) => { try { on ? sessionStorage.setItem(k, "1") : sessionStorage.removeItem(k); } catch {} };
  const was = k => { try { return sessionStorage.getItem(k) === "1"; } catch { return false; } };
  const mode = () => (document.body.classList.contains("ppmode") ? "photos" : document.body.classList.contains("penmode") ? "pens" : document.body.classList.contains("secmode") ? "sections" : "");
  const label = () => { const m = mode(); fab.textContent = m === "photos" ? "✓ Done with photos" : m === "pens" ? "✓ Done editing" : m === "sections" ? "✓ Done with sections" : "✎ Edit"; fab.setAttribute("aria-pressed", String(!!m)); };
  const shut = () => { menu.hidden = true; fab.setAttribute("aria-expanded", "false"); };

  // photos
  const link = (q, id) => `${E}#/photos/${id ? encodeURIComponent(id) : "new"}?${q ? q + "&" : ""}back=${encodeURIComponent(S.page)}`;
  const spotLink = (k, look) => link(`page=${encodeURIComponent(S.scope)}&spot=${encodeURIComponent(k)}${look ? `&layout=${encodeURIComponent(look)}` : ""}`);
  const photosOn = () => {
    pensOff(); sectionsOff();
    document.body.classList.add("ppmode");
    $$("[data-b]").forEach(el => {
      const k = el.dataset.b, pos = el.dataset.bs || "";
      // a named spot (the day-out montage) takes one set of photos: once it has them, its own button changes them
      const look = el.dataset.spotLook, named = el.dataset.spotName;
      if (named && el.previousElementSibling?.matches("figure[data-pp]")) return;
      if (pos.includes("b")) el.insertAdjacentHTML("beforebegin", `<a class="ppadd" href="${spotLink("before:" + k, look)}">＋ ${named ? h("Add photos to " + named.replace(/^The /, "the ")) : "Add a photo here"}</a>`);
      if (pos.includes("a")) el.insertAdjacentHTML("afterend", `<a class="ppadd" href="${spotLink("after:" + k)}">＋ Add a photo here</a>`);
    });
    $$("[data-pp-hid]").forEach(el => { el.hidden = false; el.classList.add("ppghost"); });
    $$("figure[data-pp]").forEach(f => f.insertAdjacentHTML("afterbegin", `<a class="ppfix" href="${link("", f.dataset.pp)}">✎ Change this photo</a>`));
    $$("[data-pi]:not(img)").forEach(li => { // the photo wall, and empty photo frames
      const row = li.dataset.ppSwap, frame = li.dataset.img === undefined;
      li.insertAdjacentHTML("beforeend", `<a class="ppfix" href="${row ? link("", row) : spotLink(li.dataset.pi)}">${frame && !row ? "＋ Put a photo here" : row && !frame && !li.dataset.img ? "👁 Hidden" : "✎ Change photo"}</a>`);
    });
    $$("img[data-pi]").forEach(img => {
      const row = img.dataset.ppSwap || img.closest("[data-pp-hid]")?.dataset.ppHid;
      img.insertAdjacentHTML("beforebegin", `<a class="ppfix" href="${row ? link("", row) : spotLink(img.dataset.pi)}">${row && img.closest("[data-pp-hid]") ? "👁 Hidden: change or show it" : "✎ Change or hide this photo"}</a>`);
    });
    remember("tt-pp-mode", true); label();
  };
  const photosOff = () => {
    if (mode() !== "photos") return;
    document.body.classList.remove("ppmode");
    $$(".ppadd, .ppfix").forEach(a => a.remove());
    $$(".ppghost").forEach(el => { el.hidden = true; el.classList.remove("ppghost"); });
    remember("tt-pp-mode", false); label();
  };

  // sections: "+ Add a section here" below the top of the page and below each section (after any already added there,
  // so a new one goes under them), and a link on each added section to change it
  const secLink = (q, id) => `${E}#/sections/${id ? encodeURIComponent(id) : "new"}?${q ? q + "&" : ""}back=${encodeURIComponent(S.page)}`;
  const sectionsOn = () => {
    pensOff(); photosOff();
    document.body.classList.add("secmode");
    $$("[data-sec]").forEach(el => {
      let at = el;
      while (at.nextElementSibling?.matches("section[data-ps]")) at = at.nextElementSibling;
      at.insertAdjacentHTML("afterend", `<div class="secadd-row"><a class="secadd" href="${secLink(`page=${encodeURIComponent(S.scope)}&spot=${encodeURIComponent(el.dataset.sec)}`)}">＋ Add a section here</a></div>`);
    });
    $$("section[data-ps]").forEach(sec => sec.insertAdjacentHTML("afterbegin", `<a class="ppfix" href="${secLink("", sec.dataset.ps)}">✎ Change this section</a>`));
    remember("tt-sec-mode", true); label();
  };
  const sectionsOff = () => {
    if (mode() !== "sections") return;
    document.body.classList.remove("secmode");
    $$(".secadd-row, section[data-ps] > .ppfix").forEach(a => a.remove());
    remember("tt-sec-mode", false); label();
  };

  // a pencil on each thing on the page; things drawn later (they come from the database) get one as they arrive
  const addPens = () => $$("[data-edit]").forEach(el => {
    if ($(":scope > .editpen", el)) return;
    const [list, id] = el.dataset.edit.split(":");
    el.insertAdjacentHTML("beforeend", `<a class="editpen" href="${E}#/${h(list)}/${encodeURIComponent(id)}?back=${encodeURIComponent(S.page)}" data-pen="${h(el.dataset.edit)}" aria-label="${h(`Edit ${el.dataset.editName || "this"}`)}">✎ Edit</a>`);
  });
  const watch = new MutationObserver(() => { if (mode() === "pens") addPens(); });
  function pensOn() {
    photosOff(); sectionsOff();
    document.body.classList.add("penmode");
    addPens();
    watch.observe(document.body, { childList: true, subtree: true });
    remember("tt-pen-mode", true); label();
  }
  function pensOff() {
    if (mode() !== "pens") return;
    watch.disconnect();
    document.body.classList.remove("penmode");
    $$(".editpen").forEach(a => a.remove());
    remember("tt-pen-mode", false); label();
  }
  document.addEventListener("click", e => {
    const pen = e.target.closest(".editpen");
    if (pen) { try { sessionStorage.setItem("tt-pen-at", pen.dataset.pen); } catch {} return; } // to come back to it
    if (!menu.hidden && !e.target.closest(".editfabs")) shut();
  });

  fab.addEventListener("click", () => {
    if (mode() === "photos") return photosOff();
    if (mode() === "pens") return pensOff();
    if (mode() === "sections") return sectionsOff();
    menu.hidden = !menu.hidden;
    fab.setAttribute("aria-expanded", String(!menu.hidden));
    if (!menu.hidden) $("button, a", menu)?.focus();
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { shut(); fab.focus(); } });
  $("[data-ppmode]", menu)?.addEventListener("click", () => { shut(); photosReady.then(photosOn); });
  $("[data-pens]", menu)?.addEventListener("click", () => { shut(); pensOn(); });
  $("[data-secmode]", menu)?.addEventListener("click", () => { shut(); sectionsReady.then(sectionsOn); });

  // opened from the editor's Photos or Sections (?edit=photos, ?edit=sections), or back from the edit page: that mode,
  // and the thing that was being edited in view
  const ask = new URLSearchParams(location.search).get("edit");
  if (ask) { const u = new URL(location.href); u.searchParams.delete("edit"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); }
  if ((ask === "photos" || (!ask && was("tt-pp-mode"))) && spotsHere) photosReady.then(photosOn);
  else if ((ask === "sections" || (!ask && was("tt-sec-mode"))) && slotsHere) sectionsReady.then(sectionsOn);
  else if ((ask === "things" || (!ask && was("tt-pen-mode"))) && lists.length) pensOn();
  let at = null;
  try { at = sessionStorage.getItem("tt-pen-at"); sessionStorage.removeItem("tt-pen-at"); } catch {}
  if (at) {
    let tries = 0;
    const find = () => {
      const el = $$("[data-edit]").find(x => x.dataset.edit === at);
      if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("penflash"); }
      else if (++tries < 25) setTimeout(find, 200);
    };
    find();
  }
}

/* ---------- start ---------- */
// (photos added to the page start above, as soon as the script runs)
renderHelp();
$$("[data-goals]").forEach(renderGoals);
renderStats();
renderAnimals();
$$("[data-rescues]").forEach(renderRescues);
$$("[data-horses]").forEach(renderHorses);
$$("[data-spotlight]").forEach(renderSpotlight);
$$("[data-events]").forEach(renderEvents);
$$("[data-collabs]").forEach(renderCollabs);
$$("[data-partner-links]").forEach(renderPartnerLinks);
$$("[data-sniffari]").forEach(renderSniffari);
$$("[data-fosters]").forEach(renderFosters);
$$("[data-videos]").forEach(renderVideos);
$$("[data-places]").forEach(renderPlaces);
$$("[data-adventures]").forEach(renderAdventures);
$$("[data-articles]").forEach(renderArticles);
$$("[data-supporters]").forEach(renderSupporters);
$$("[data-fanart]").forEach(renderFanart);
$$("form[data-fanart-form]").forEach(setupFanartForm);
if ($("[data-lost-ours],[data-lost-wall]")) renderLost();
$$("form[data-lost-form]").forEach(setupLostForm);
$$("[data-gamephoto-wishlist]").forEach(renderGamePhotoWishlist);
$$("[data-gamephoto-thanks]").forEach(renderGamePhotoThanks);
$$("form[data-gamephoto-form]").forEach(setupGamePhotoForm);
$$("[data-checked-by]").forEach(renderCheckedBy);
countView();
})();
