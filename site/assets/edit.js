/* TheTerr0rTw!ns site editor (/edit/).
   - Signs in with email and password through Supabase Auth (its REST API, no libraries) and keeps the
     session on this device, refreshing it before it runs out.
   - Reads and writes the same tables as the public site. The database decides who may edit
     (public.admins and row-level security); this page only makes it easy.
   - Everything from the database is shown as text, never as HTML: messages come from the public.
   - Photos are resized and saved as a new JPEG in the browser before upload, which leaves hidden
     data like GPS location behind. */
(() => {
if (window.top !== window.self) { document.body.textContent = ""; return; } // never inside someone else's page

const CFG = JSON.parse(document.getElementById("config").textContent);
const API = CFG.supabaseUrl, KEY = CFG.supabaseKey;
const app = document.getElementById("app");
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const h = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };
const photoUrl = u => { try { return u ? safeUrl(new URL(u, new URL(CFG.base || "/", location.href)).href) : ""; } catch { return ""; } };
const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
const daysAgo = d => (d ? Math.round((new Date(today()) - new Date(d)) / 864e5) : null);
const nice = d => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
// a moment (timestamptz), in this device's time: "Fri, Oct 31, 9:00 AM", or just the day
const niceAt = ts => new Date(ts).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const niceDay = ts => new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const future = ts => !!ts && new Date(ts).getTime() > Date.now();
// for a day-and-time box, in this device's time: "2026-10-31T09:00"
const localInput = ts => { const d = new Date(ts), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const tomorrow9 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.toISOString(); };
const inTime = ts => { const m = Math.round((new Date(ts) - Date.now()) / 6e4); return m < 60 ? `in ${plural(Math.max(m, 1), "minute")}` : m < 36 * 60 ? `in ${plural(Math.round(m / 60), "hour")}` : `in ${plural(Math.round(m / 1440), "day")}`; };
const slugify = s => String(s).toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60) || "item";
const label = (opts, v) => (opts.find(o => o[0] === v) || [, v || ""])[1];
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/* ---------- toast ---------- */
const toastEl = $("#toast");
let toastT;
function toast(msg, bad) {
  toastEl.textContent = msg;
  toastEl.className = "toast show" + (bad ? " bad" : "");
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.className = "toast"; }, bad ? 6000 : 2600);
}

/* ---------- signing in ---------- */
class SignedOut extends Error {}
const SKEY = "tt-editor-session";
let session = null, editorCheck = null;
try { session = JSON.parse(localStorage.getItem(SKEY)); } catch {}
function keep(j) {
  session = j ? { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, email: j.user?.email || session?.email || "" } : null;
  try { session ? localStorage.setItem(SKEY, JSON.stringify(session)) : localStorage.removeItem(SKEY); } catch {}
}
async function authCall(path, body) {
  let r;
  try { r = await fetch(`${API}/auth/v1/${path}`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch { throw new Error("Can't reach the sign-in service. Check your connection and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.msg || j.message || "Something went wrong."), { status: r.status, code: j.error_code || j.error || "" });
  return j;
}
let refreshing = null;
async function token() {
  if (!session) throw new SignedOut();
  if (Date.now() < session.exp - 60e3) return session.access;
  refreshing ??= authCall("token?grant_type=refresh_token", { refresh_token: session.refresh }).then(keep).finally(() => { refreshing = null; });
  try { await refreshing; }
  catch (e) { if (e.status) { keep(null); throw new SignedOut(); } throw e; } // offline: keep the session for later
  return session.access;
}

/* ---------- database ---------- */
function friendly(j, status) {
  const m = (j && (j.message || j.hint)) || "";
  if (j?.code === "42501" || status === 403) return "This account isn't allowed to make that change.";
  if (j?.code === "23505") return "That one already exists.";
  if (j?.code === "23503") return "It belonged to something that's been deleted too. Restore that first.";
  if (j?.code === "P0001" && m) return m;
  if (/animals_check/.test(m)) return "The adoption date can't be before the video date.";
  if (j?.code === "23514") return "One of the answers isn't allowed. Check the form and try again.";
  if (j?.code === "23502") return "Something required is missing.";
  if (j?.code === "22007" || j?.code === "22008") return "One of the dates isn't a real date.";
  return m ? `That didn't save: ${m}` : "That didn't save. Please try again.";
}
async function db(method, path, body, prefer) {
  const headers = { apikey: KEY, Authorization: `Bearer ${await token()}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  let r;
  try { r = await fetch(`${API}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error("Can't reach the database. Check your connection and try again."); }
  if (r.status === 401) { keep(null); throw new SignedOut(); }
  const text = await r.text();
  let j = null;
  try { j = text ? JSON.parse(text) : null; } catch {}
  if (!r.ok) throw Object.assign(new Error(friendly(j, r.status)), { code: j?.code });
  return j;
}
const NOT_SAVED = "That change wasn't saved. This account may not be on the editor list.";
const api = {
  list: (t, q) => db("GET", `${t}?${q}`),
  add: async (t, row) => (await db("POST", `${t}?select=*`, row, "return=representation"))[0],
  save: async (t, id, patch) => {
    const r = await db("PATCH", `${t}?id=eq.${encodeURIComponent(id)}&select=*`, patch, "return=representation");
    if (!r?.length) throw new Error(NOT_SAVED);
    return r[0];
  },
  drop: async (t, id) => {
    const r = await db("DELETE", `${t}?id=eq.${encodeURIComponent(id)}&select=id`, undefined, "return=representation");
    if (!r?.length) throw new Error(NOT_SAVED);
  },
};
const amEditor = () => (editorCheck ??= db("POST", "rpc/is_admin", {}).catch(e => { editorCheck = null; throw e; }));

/* ---------- photos ---------- */
// returns the new JPEG and its size. short: make it this many pixels on its short side instead (for a small copy).
async function shrink(file, { alpha = false, short = 0 } = {}) {
  if (file.type && !file.type.startsWith("image/")) throw new Error("That file isn't a photo.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error("This photo can't be opened here. Try a JPEG or PNG, or a screenshot of it."); }
    const MAX = 1600, s = Math.min(1, short ? short / Math.min(img.naturalWidth, img.naturalHeight) : MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * s));
    c.height = Math.max(1, Math.round(img.naturalHeight * s));
    const g = c.getContext("2d");
    if (!alpha) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0, c.width, c.height);
    // A new image drawn from the canvas carries only the pixels: no GPS, camera or date data. Pictures that need a
    // see-through background (alpha, like the games' art) stay PNGs.
    const type = alpha ? "image/png" : "image/jpeg";
    const blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error("This photo couldn't be prepared."))), type, 0.82));
    return { blob, w: c.width, h: c.height, type, ext: alpha ? "png" : "jpg" };
  } finally { URL.revokeObjectURL(url); }
}
// returns the photo's address and size: { url, w, h }
async function upload(file, folder, name, opts) {
  const { blob, w, h, type, ext } = await shrink(file, opts);
  const path = `${folder}/${Date.now().toString(36)}-${slugify(name)}.${ext}`;
  await putPhoto(path, blob, type);
  // and its small copy, for cards (site/assets/pagephotos.js). If that doesn't work, the site shows the full photo
  // until the daily check below makes one.
  if (ext === "jpg") {
    try { const sm = await shrink(blob, { short: SMALL_SIDE }); await putPhoto(PagePhotos.smallName(path), sm.blob, sm.type); }
    catch (e) { if (e instanceof SignedOut) throw e; console.warn("small copy:", e.message); }
  }
  return { url: `${API}/storage/v1/object/public/photos/${path}`, w, h };
}
const SMALL_SIDE = 480; // a small copy's short side, in pixels: sharp on the biggest cards, on the sharpest phone screens
async function putPhoto(path, blob, type) {
  let r;
  try {
    r = await fetch(`${API}/storage/v1/object/photos/${path}`, {
      method: "POST",
      headers: { apikey: KEY, Authorization: `Bearer ${await token()}`, "Content-Type": type, "x-upsert": "false", "cache-control": "max-age=31536000" },
      body: blob,
    });
  } catch { throw new Error("The photo didn't upload. Check your connection and try again."); }
  if (r.status === 401) { keep(null); throw new SignedOut(); }
  if (!r.ok) throw new Error("The photo didn't upload. " + ((await r.json().catch(() => ({}))).message || ""));
}

/* ---------- photos nothing uses any more ----------
   A photo file stays online at its address until it's deleted, even after it's replaced or removed on the edit page.
   So once a day, and after a save that changes a photo, files nothing points to are deleted: not shown on the site,
   not on a hidden item, and not on anything waiting in Recently deleted. Files from the last 2 days are left alone,
   in case they were just added to a form that hasn't been saved yet. Photos added to the pages are a folder deeper
   (pages/help/…), and are {url, alt} rather than bare addresses. A photo's small copy (….sm.jpg) stays as long as the
   photo does.
   The same daily check makes any missing small copies: for photos from before there were small copies, and any whose
   small copy didn't upload. */
const PHOTOS = `${API}/storage/v1/object/public/photos/`;
async function storage(method, path, body) {
  const r = await fetch(`${API}/storage/v1/object/${path}`, { method, headers: { apikey: KEY, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (r.status === 401) { keep(null); throw new SignedOut(); }
  if (!r.ok) throw new Error(`photos ${method} ${r.status}`);
  return r.json();
}
const listPhotos = prefix => storage("POST", "list/photos", { prefix, limit: 1000, offset: 0, sortBy: { column: "name", order: "asc" } });
async function allPhotoFiles() {
  const files = [];
  const walk = async (prefix, depth) => {
    for (const f of await listPhotos(prefix)) {
      const name = prefix ? `${prefix}/${f.name}` : f.name;
      if (f.id) files.push({ ...f, name });
      else if (depth < 2) await walk(name, depth + 1);
    }
  };
  await walk("", 0);
  return files;
}
async function tidyPhotos(files) {
  const used = new Set(), note = u => { u = u?.url ?? u; if (typeof u === "string" && u.startsWith(PHOTOS)) used.add(decodeURIComponent(u.slice(PHOTOS.length).split("?")[0])); };
  const [rows, many, deleted] = await Promise.all([
    Promise.all(["animals", "goals", "collabs", "places", "videos", "articles", "fanart", "match_pairs", "game_art", "page_sections", "memorials", "memorial_links"].map(t => api.list(t, "select=photo_url&photo_url=not.is.null"))),
    Promise.all(["adventures", "page_photos", "articles"].map(t => api.list(t, "select=photos"))),
    api.list("content_history", "select=data&op=eq.delete&restored_at=is.null"),
  ]);
  rows.flat().forEach(r => note(r.photo_url));
  many.flat().forEach(r => (r.photos || []).forEach(note));
  deleted.forEach(h => { note(h.data?.photo_url); (Array.isArray(h.data?.photos) ? h.data.photos : []).forEach(note); });
  const before = Date.now() - 2 * 864e5, isSmall = n => /\.sm\.jpg$/.test(n);
  const keep = n => used.has(n) || (isSmall(n) && used.has(n.replace(/\.sm\.jpg$/, ".jpg")));
  const unused = files.filter(f => !keep(f.name) && new Date(f.created_at).getTime() < before).map(f => f.name);
  if (unused.length) await storage("DELETE", "photos", { prefixes: unused });
  return unused;
}
// small copies for the photos that are still there and don't have one yet (a few dozen at most each time)
async function makeSmallCopies(files, gone = []) {
  const names = new Set(files.map(f => f.name)), skip = new Set(gone);
  const need = files.map(f => f.name).filter(n => /\.jpg$/.test(n) && !/\.sm\.jpg$/.test(n) && !skip.has(n) && !names.has(PagePhotos.smallName(n))).slice(0, 60);
  let made = 0;
  for (const n of need) {
    try {
      const r = await fetch(PHOTOS + n.split("/").map(encodeURIComponent).join("/"));
      if (!r.ok) continue;
      const sm = await shrink(await r.blob(), { short: SMALL_SIDE });
      await putPhoto(PagePhotos.smallName(n), sm.blob, sm.type);
      made++;
    } catch (e) { if (e instanceof SignedOut) throw e; console.warn("small copy of " + n + ":", e.message); }
  }
  return made;
}
// at most once a day per device, and never in the way: a problem here only shows in the browser's console
function tidyPhotosNow(force) {
  let last = "";
  try { last = localStorage.getItem("tt-photo-tidy") || ""; } catch {}
  if (!force && last === today()) return;
  try { localStorage.setItem("tt-photo-tidy", today()); } catch {}
  (async () => {
    const files = await allPhotoFiles();
    let gone = [];
    try { gone = await tidyPhotos(files); } catch (e) { if (e instanceof SignedOut) throw e; console.warn("tidying photos:", e.message); }
    await makeSmallCopies(files, gone);
  })().catch(e => { if (!(e instanceof SignedOut)) console.warn("photos:", e.message); });
}

/* ---------- framing a photo: drag to move it, pinch to zoom ----------
   Shows the photo in the shape it has on the site (a square card, a wide banner...) and saves where it's centered and
   how far it's zoomed in, {x, y, z} (site/assets/pagephotos.js frames it the same way on the site). The photo itself
   is never cut. One finger or the mouse drags it; two fingers pinch to zoom; the slider, − and +, the mouse wheel and
   the + and − keys zoom too; arrow keys move it. A double tap, or "Center it", starts again.
   shapes: [{ a: width ÷ height (0 for the photo's own), label }], the first being the big one to frame it in. */
const PP = window.PagePhotos;
const frameView = (img, f) => { Object.assign(img.style, { objectPosition: "", transform: "", transformOrigin: "", clipPath: "" }, PP.frameStyle(f)); };
// framing shown on photos in the edit page's own lists and forms (data-frame="{x, y, z}")
const showFrames = root => $$("img[data-frame]", root).forEach(i => { try { frameView(i, JSON.parse(i.dataset.frame)); } catch {} });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function openFramer({ url, shapes, frame }) {
  return new Promise(done => {
    const dlg = document.createElement("dialog");
    dlg.className = "framer";
    dlg.innerHTML = `<form method="dialog" class="fr">
      <h2>Adjust the photo</h2>
      <p class="hint">Drag the photo to move it. Pinch, or use the slider, to zoom in. Double-tap to start again.</p>
      <div class="fr-stage" tabindex="0" role="img" aria-label="The photo, as it will show. Arrow keys move it; plus and minus zoom."><img alt="" draggable="false"><span class="fr-grid" aria-hidden="true"></span></div>
      <div class="fr-zoom"><button type="button" class="xbtn" data-zoom="-1" aria-label="Zoom out">−</button>
        <input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"><button type="button" class="xbtn" data-zoom="1" aria-label="Zoom in">+</button></div>
      ${shapes.length > 1 ? `<div class="fr-also">${shapes.slice(1).map((s, i) => `<figure><span class="fr-mini" data-i="${i + 1}"><img alt=""></span><figcaption>${h(s.label || "")}</figcaption></figure>`).join("")}</div>` : ""}
      <div class="fr-foot"><button type="button" class="btn ghost sm" data-reset>Center it</button>
        <span class="fr-btns"><button class="btn royal" value="done">Done</button><button class="btn ghost" value="cancel">Cancel</button></span></div>
    </form>`;
    document.body.append(dlg);
    const stage = $(".fr-stage", dlg), main = $("img", stage), slider = $("input[type=range]", dlg), imgs = $$("img", dlg);
    let x = 50, y = 50, z = 1, ai = 1, af = 1;
    const f0 = PP.frame(frame);
    if (f0) ({ x, y, z } = f0);
    // what part of the photo shows in the big frame: its width and height, and left and top edges, as fractions
    const size = () => ({ w: Math.min(1, af / ai) / z, h: Math.min(1, ai / af) / z });
    const crop = () => { const s = size(); return { ...s, L: x / 100 * (1 - s.w), T: y / 100 * (1 - s.h) }; };
    const setCrop = (L, T) => {
      const s = size();
      if (s.w < 1) x = clamp(L, 0, 1 - s.w) / (1 - s.w) * 100;
      if (s.h < 1) y = clamp(T, 0, 1 - s.h) / (1 - s.h) * 100;
    };
    const show = () => { imgs.forEach(i => frameView(i, { x, y, z })); slider.value = String(z); };
    // zoom to nz, keeping the bit of the photo under (px, py) of the frame (fractions) at (tx, ty)
    const zoomAt = (px, py, nz, tx = px, ty = py) => {
      const c = crop(), ix = c.L + px * c.w, iy = c.T + py * c.h;
      z = clamp(nz, 1, 4);
      const s = size();
      setCrop(ix - tx * s.w, iy - ty * s.h);
      show();
    };
    const reset = () => { x = 50; y = 50; z = 1; show(); };

    const pts = new Map(); let pinch = null, tap = null;
    const at = e => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
    stage.addEventListener("pointerdown", e => {
      try { stage.setPointerCapture(e.pointerId); } catch {}
      pts.set(e.pointerId, at(e));
      stage.classList.add("moving");
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; }
      e.preventDefault();
    });
    stage.addEventListener("pointermove", e => {
      if (!pts.has(e.pointerId)) return;
      const was = pts.get(e.pointerId), now = at(e);
      pts.set(e.pointerId, now);
      if (pts.size === 1) { // drag: the photo follows the finger
        const c = crop();
        setCrop(c.L - (now.x - was.x) * c.w, c.T - (now.y - was.y) * c.h);
        show();
      } else if (pts.size === 2 && pinch) { // pinch: zoom around the fingers, and move with them
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (pinch.d > 0.01) zoomAt(pinch.m.x, pinch.m.y, z * d / pinch.d, m.x, m.y);
        pinch = { d, m };
      }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) stage.classList.remove("moving");
      // a double tap starts again
      if (e.type === "pointerup") {
        const now = Date.now();
        if (tap && now - tap.t < 320 && Math.hypot(p.x - tap.x, p.y - tap.y) < 0.06) { reset(); tap = null; } else tap = { t: now, x: p.x, y: p.y };
      }
    };
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener("wheel", e => { e.preventDefault(); const p = at(e); zoomAt(p.x, p.y, z * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    stage.addEventListener("keydown", e => {
      const c = crop(), k = e.key;
      if (k === "ArrowLeft" || k === "ArrowRight") setCrop(c.L + (k === "ArrowLeft" ? -0.04 : 0.04) * c.w, c.T);
      else if (k === "ArrowUp" || k === "ArrowDown") setCrop(c.L, c.T + (k === "ArrowUp" ? -0.04 : 0.04) * c.h);
      else if (k === "+" || k === "=") return zoomAt(0.5, 0.5, z * 1.15);
      else if (k === "-" || k === "_") return zoomAt(0.5, 0.5, z / 1.15);
      else if (k === "0") return reset();
      else return;
      e.preventDefault(); show();
    });
    slider.addEventListener("input", () => zoomAt(0.5, 0.5, Number(slider.value)));
    $$("[data-zoom]", dlg).forEach(b => b.addEventListener("click", () => zoomAt(0.5, 0.5, Number(b.dataset.zoom) > 0 ? z * 1.25 : z / 1.25)));
    $("[data-reset]", dlg).addEventListener("click", reset);
    dlg.addEventListener("close", () => {
      const ok = dlg.returnValue === "done";
      dlg.remove();
      const r1 = v => Math.round(v * 10) / 10;
      done(ok ? PP.frame({ x: r1(x), y: r1(y), z: Math.round(z * 100) / 100 }) || null : undefined);
    });
    // the frames take the shapes the photo has on the site, once its own shape is known
    imgs.forEach(i => { i.src = photoUrl(url); });
    main.decode().catch(() => {}).then(() => {
      ai = main.naturalWidth && main.naturalHeight ? main.naturalWidth / main.naturalHeight : 1;
      af = shapes[0].a || ai;
      stage.style.aspectRatio = String(af);
      stage.style.width = `min(100%, ${Math.round(58 * af * 100) / 100}dvh)`; // tall photos fit on the screen too
      $$(".fr-mini", dlg).forEach(m => { m.style.aspectRatio = String(shapes[m.dataset.i].a || ai); });
      show();
    });
    dlg.showModal();
    stage.focus();
  });
}

/* ---------- what can be edited ---------- */
const STATUS = [["looking", "Still looking"], ["foster", "In foster"], ["adopted", "Adopted"], ["sanctuary", "In sanctuary"], ["placed", "Placed or released"],
  ["unknown", "Unknown (lost contact)"], ["passed", "In memory (passed away)"]];
const SPECIES = [["dog", "Dog"], ["cat", "Cat"], ["horse", "Horse"], ["bird", "Bird"], ["other", "Other"]];
const SHOWN_ON = [["helped", "Happy Tales"], ["spotlight", "Animal Story Spotlight (on Stories)"]];
const EMOJI = { dog: "🐶", cat: "🐱", horse: "🐴", bird: "🐦", other: "🐾" };
const KINDS = [["rescue", "Rescue"], ["shelter", "Shelter"], ["sanctuary", "Sanctuary"]];
const TAGS = [["free", "Free"], ["half", "Half-day option"], ["kids", "Kids welcome"], ["first", "Good for first-timers"], ["sleepover", "Sleepovers"]];
const FOSTER_TAGS = [["free", "Free to foster"], ["dogs", "Dogs"], ["cats", "Cats"], ["kittens", "Kittens"], ["puppies", "Puppies"], ["medical", "Medical"],
  ["short", "Short stays"], ["sleepover", "Sleepovers"], ["adopt", "Foster to adopt"]];
const LINK_COLS = [{ key: "label", label: "What it says", max: 80, ph: "Amazon wish list", need: true }, { key: "url", label: "Link", url: true, need: true }];
// whether a collaboration is coming up, happening now or done, from its dates (the site works it out the same way)
const collabWhen = c => { const now = today(); return c.starts_on > now ? "soon" : c.ongoing || (c.ends_on || c.starts_on) >= now ? "now" : "past"; };
const WHEN = [["soon", "Coming up"], ["now", "Happening now"], ["past", "Done"]];
const HELPCATS = [["food", "Food and supplies"], ["vet", "Vet bills"], ["behavior", "Behavior help"], ["housing", "Housing and pet deposits"], ["rehoming", "Rehoming without a shelter"], ["birds", "Bird care"], ["financing", "Credit cards and loans"], ["abuse", "Reporting animal abuse"],
  ["rescues", "Small local rescues"], ["tnr", "Spay, neuter and community cats"], ["breedhousing", "Breed-friendly apartments"],
  ["wildlife", "Wild animal help: who to call"], ["wildgroups", "Wildlife groups and sanctuaries"],
  ["crisis", "Crisis lines (Caring for Yourself)"], ["dv", "Abuse at home (Caring for Yourself)"], ["mental", "Mental health (Caring for Yourself)"], ["grief", "Grieving a pet (Caring for Yourself)"]];
// The city sections on the help pages a listing goes in (help_resources.cities), in the order the site lists them.
const CITIES = [["virginia-beach", "Virginia Beach"], ["norfolk", "Norfolk"], ["chesapeake", "Chesapeake"], ["portsmouth", "Portsmouth"], ["suffolk", "Suffolk"],
  ["hampton", "Hampton"], ["newport-news", "Newport News"], ["hampton-roads", "All of Hampton Roads"], ["further", "Further Abroad"]];
const citiesOf = r => (r.cities || []).map(c => label(CITIES, c)).join(", ");
const TOPICS = { partner: "Partnership", help: "Help keeping a pet", dog: "About a dog", sniffari: "Day-out program", request: "Video request or question", other: "Something else" };
const RANK = { looking: 0, foster: 1, adopted: 2, sanctuary: 3, placed: 4, unknown: 5, passed: 6 };
const byName = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true });
const stale = (d, days) => d === null || d === undefined || daysAgo(d) >= days;
const platform = u => {
  let host = "";
  try { host = new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
  return /(^|\.)tiktok\.com$/.test(host) ? "TikTok" : /(^|\.)instagram\.com$/.test(host) ? "Instagram" : /(^|\.)(youtube\.com|youtu\.be)$/.test(host) ? "YouTube"
    : /(^|\.)(facebook\.com|fb\.watch)$/.test(host) ? "Facebook" : host;
};

// Photos on the pages: the pages, and every spot a photo can go on each, come from the build (site/photospots.mjs).
const PAGES = (CFG.areas || []).filter(a => CFG.spots?.[a.scope]?.length).map(a => [a.scope, a.title]);
const pageTitle = page => label(PAGES, page);
const CHANGE_GROUP = "Change or hide a photo already on the page";
const spotsOf = page => [...(CFG.spots?.[page] || []), ...(CFG.pics?.[page] || []).map(p => ({ ...p, g: CHANGE_GROUP }))];
const spotName = r => spotsOf(r.page).find(s => s.k === r.spot)?.l || "";
const isSwap = v => /^i\./.test(v.spot || "");
const picOf = v => (CFG.pics?.[v.page] || []).find(p => p.k === v.spot);
// Sections added to the pages: the pages that have places for one, and the places on each (from the build)
const SEC_PAGES = (CFG.areas || []).filter(a => CFG.slots?.[a.scope]?.length).map(a => [a.scope, a.title]);
const slotsOf = page => CFG.slots?.[page] || [];
const slotName = r => slotsOf(r.page).find(s => s.k === r.spot)?.l || "";
const SIDES = [["right", "On the right"], ["left", "On the left"]];
const SHAPE_CHOICES = [["original", "As taken"], ["square", "Square"], ["wide", "Wide"], ["tall", "Tall"]];
const LOOKS = [["full", "Full width"], ["banner", "Wide banner"], ["left", "Beside the text, photo on the left"], ["right", "Beside the text, photo on the right"],
  ["small", "Small, in the middle"], ["row", "A row of photos"], ["montage", "A photo montage"]];

// Fields marked more fold away under "More options"; those marked onSite go in the "On the site" box that ends every form.
const LEVEL_CHOICES = [[1, "Level 1 (easy)"], [2, "Level 2"], [3, "Level 3 (hard)"]];
const LIGHT_CHOICES = [["green", "Green: go"], ["yellow", "Yellow: slow down"], ["red", "Red: stop"]];
const GAME_SPECIES = [["dog", "Dog"], ["cat", "Cat"], ["bunny", "Bunny"]];
const QUESTION_KINDS = [["mc", "Multiple choice"], ["tf", "True or false"], ["scenario", "Scenario"]];
const ART_KINDS = [["dog", "Dog"], ["cat", "Cat"], ["bunny", "Bunny"], ["bone", "Bone"], ["bowl", "Food bowl"]];
const SC_TOPICS = [["pets", "Pets"], ["wildlife", "Wildlife"], ["firstaid", "First aid"], ["aware", "Staying aware"]];
const SC_ICONS = { pets: "🐾", wildlife: "🦉", firstaid: "🩹", aware: "👀" };
const CHECK_PLACES = [["sc", "What Would You Do?"], ["gog", "Go on Green"], ["bs", "Baby Steps"], ["quiz", "The quizzes"], ["match", "Matching"], ["aga", "The whole Alliance page"]];
const SHOW = { name: "published", type: "toggle", label: "Show on the site", help: "Turn this off to hide it without losing anything.", dflt: true, onSite: true };
const SORT = { name: "sort", type: "number", label: "Order", help: "Lower numbers show first. The ↑ ↓ arrows on the list set this for you.", dflt: 100, more: true };
// When it goes live: as soon as it's saved, or on its own at a set time (publish_at). The database keeps it from visitors
// until then. Every section gets this, straight after "Show on the site".
const LIVE = { name: "publish_at", type: "golive", label: "When should it go live?", when: v => v.published, onSite: true,
  help: "Pick a day and time, in this phone's time zone, and it goes live on its own then. Until then only editors can see it, here. Phones with notifications on get one when it's live." };
const postTime = r => new Date(r.publish_at || r.created_at).getTime();

const SECTIONS = {
  squawk: {
    table: "articles", title: "Twin Squawk", one: "post", kind: "Twin Squawk post", icon: "🦜",
    intro: "The news page: rescue updates, shelter news, your day outs and what's coming up, newest first. Put a post up now, or pick a time for it to go live on its own.",
    query: "select=*&order=created_at.desc",
    titleOf: r => r.title,
    order: (a, b) => postTime(b) - postTime(a),
    row: r => ({ title: r.title, emoji: "🦜", photo: r.photo_url, frame: r.photo_frame, sub: niceDay(r.publish_at || r.created_at), flags: [!r.published && "Hidden"] }),
    link: r => `${CFG.siteUrl || CFG.base}twin-squawk/${r.slug}/`,
    // whether its own page, with its link preview, is up yet: the site is rebuilt within about 15 minutes of a post going live
    built: r => fetch(`${CFG.base}twin-squawk/${encodeURIComponent(r.slug)}/`, { method: "HEAD", cache: "no-store" }).then(x => x.ok, () => false),
    fields: [
      { name: "title", type: "text", label: "Headline", required: true, max: 200, help: "Like “Tyce found his family”." },
      { name: "summary", type: "textarea", rows: 2, max: 400, label: "Short summary", help: "A line or two. Shown under the headline on the list, and at the top of the post." },
      { name: "body", type: "textarea", rows: 12, max: 20000, label: "The post", help: "Leave a blank line between paragraphs. To add a heading, start a line with ## and a space, like “## Meeting day”." },
      { name: "photo_url", type: "photo", label: "Cover photo", folder: "articles", frame: "photo_frame", shapes: [{ a: 16 / 9, label: "On the post" }] },
      { name: "photo_alt", type: "text", label: "What's in the cover photo", max: 300, when: v => !!v.photo_url,
        help: "A few words for people who can't see it, like “Tyce on his leash, meeting his new family”.",
        validate: (v, vals) => (vals.photo_url && !v ? "Add a short description of the photo, for people who can't see it." : "") },
      { name: "photos", type: "gallery", alt: true, label: "More photos", max: 30, folder: "articles", shapes: () => [{ a: 1, label: "In the gallery" }],
        help: "Shown in a gallery at the end of the post. Add a short description for each one. Tap ⤢ on a photo to move or zoom it in its frame. Never photos of a home, or anything showing where someone lives." },
      { name: "videos", type: "rows", label: "Videos", add: "+ Add a video", bad: "Each video needs a link starting with https://",
        cols: [{ key: "title", label: "Title", max: 200, ph: "Tyce leaving the shelter" }, { key: "url", label: "Link", url: true, need: true }],
        help: "YouTube videos play right in the post. Others, like TikTok, open where they were posted. Tap Share, then Copy link." },
      { name: "links", type: "rows", label: "Links", cols: LINK_COLS, add: "+ Add a link", help: "Shown at the end of the post, like the shelter's adoption page or a fundraiser." },
      SHOW,
    ],
    beforeAdd: r => ({ ...r, slug: slugify(r.title).replace(/^-+|-+$/g, "") || "post" }),
  },
  animals: {
    table: "animals", title: "Animals", one: "animal", icon: "🐾",
    intro: "Everyone on Happy Tales, the Animal Story Spotlight (on the Stories page), the rescue cards and the Willow Woods herds.",
    query: "select=*,partner:partners(name)&order=name.asc",
    titleOf: r => r.name,
    filters: [["all", "All"], ["looking", "Still looking"], ["foster", "In foster"], ["adopted", "Adopted"], ["sanctuary", "In sanctuary"], ["unknown", "Unknown"], ["passed", "In memory"], ["spotlight", "Spotlight"], ["hidden", "Hidden"]],
    tokens: r => [r.status, r.section === "spotlight" ? "spotlight" : "", r.published ? "" : "hidden"],
    // ways to order the list: [value, what the switch says, order, the heading each group goes under]
    sorts: [["az", "A–Z", byName], ["status", "By status", (a, b) => (RANK[a.status] ?? 9) - (RANK[b.status] ?? 9) || byName(a, b), r => label(STATUS, r.status)]],
    row: r => ({ title: r.name, sub: [label(STATUS, r.status), r.partner?.name, r.section === "spotlight" && "Story Spotlight"].filter(Boolean).join(" · "), photo: r.photo_url, frame: r.photo_frame, emoji: EMOJI[r.species],
      flags: [!r.published && "Hidden", r.status === "looking" && r.published && stale(r.checked_on, 21) && "!Needs a check"] }),
    fields: [
      { name: "name", type: "text", label: "Name", required: true, max: 120 },
      { name: "species", type: "choice", label: "What kind of animal?", options: SPECIES, dflt: "dog",
        onPick: (v, el) => { if (v === "horse") el.section.value = el.status.value === "looking" ? "helped" : "spotlight"; } }, // horses aren't up for adoption unless they're still looking
      { name: "status", type: "choice", label: "Where are they now?", options: STATUS, dflt: "looking",
        onPick: (v, el) => {
          if (v === "adopted" && !el.adopted_on.value) el.adopted_on.value = today();
          if (v === "looking" && !el.checked_on.value) el.checked_on.value = today();
          if (el.species.value === "horse") el.section.value = v === "looking" ? "helped" : "spotlight";
        } },
      { name: "how_many", type: "number", label: "How many animals is this?", dflt: 1, min: 1, most: 20,
        help: "1 for one animal. For a bonded pair or a litter on one card, like “Babe & Buster”, put how many there are: the counts on Happy Tales and the home page count each of them." },
      { name: "section", type: "choice", label: "Which part of the site?", options: SHOWN_ON, dflt: "helped",
        help: "Happy Tales is for animals you featured to find a home. The Animal Story Spotlight, on the Stories page, is for animals already in a forever home or a sanctuary, like the Willow Woods horses. Pick the other one and save to move them." },
      { name: "partner_id", type: "partner", label: "Rescue or shelter" },
      { name: "photo_url", type: "photo", label: "Photo", folder: "animals", frame: "photo_frame", shapes: [{ a: 1, label: "On the card" }] },
      { name: "note", type: "textarea", rows: 2, max: 200, label: "Short note", help: "Shown under their name. Keep it to a line." },
      { name: "story", type: "textarea", rows: 8, max: 6000, label: "Their story", help: "Shown when people tap them on Happy Tales. Leave a blank line between paragraphs." },
      { name: "journey", type: "journey", label: "Their journey", help: "The steps people see when they tap this animal on Happy Tales, in order, like each visit until they leave the shelter. Leave it empty and the site uses the video and adoption dates." },
      { name: "updates", type: "updates", label: "Updates and notes", help: "Dated news, like how they're doing in their new home. The newest shows first." },
      { name: "listing_url", type: "url", label: "Link to their adoption listing", when: v => ["looking", "foster"].includes(v.status) },
      { name: "checked_on", type: "date", label: "Last checked that they're still available", today: "Checked today", dflt: today,
        help: "A dog who's still looking hides from the site 4 weeks after this date, so the site never shows a dog who's already gone.", when: v => v.status === "looking" },
      { name: "featured_on", type: "date", label: "Date of your video about them", help: "Used for the “home within 3 months” numbers." },
      { name: "adopted_on", type: "date", label: "Adoption date", when: v => v.status === "adopted" },
      { name: "passed_on", type: "date", label: "When they passed", when: v => v.status === "passed",
        help: "Optional. Their journey shows the month. In their story or an update, share only what you're comfortable with, and what the shelter is OK with. A cause isn't needed." },
      { name: "herd", type: "text", label: "Herd", max: 60, list: "herds", help: "Groups the horses on the Willow Woods page, like “Herd One”.", when: v => v.species === "horse" },
      { ...SORT, label: "Order in the herd", help: "1 shows first.", when: v => v.species === "horse" },
      { name: "transport", type: "toggle", label: "Transport run", help: "Like the puppy relay. Doesn't count in the adoption numbers.", more: true },
      { name: "people_ok", type: "toggle", label: "Everyone shown or named has OK'd it", dflt: true, help: "If this is off, the animal stays hidden." },
      SHOW,
    ],
  },
  goals: {
    table: "goals", title: "Shelter goals", one: "goal", icon: "🌾",
    intro: "Each goal belongs to a shelter, with their own numbers. Donations always go to their page.",
    query: "select=*,partner:partners(name),bars:goal_bars(*)&order=sort.asc",
    reorder: {},
    titleOf: r => r.title,
    row: r => ({ title: r.title, photo: r.photo_url, frame: r.photo_frame, emoji: "🌾",
      sub: [r.partner?.name, r.status === "met" ? `Met ${nice(r.met_on)}` : r.figures_updated_at ? `Numbers from ${nice(r.figures_updated_at)}` : "No numbers yet"].filter(Boolean).join(" · "),
      flags: [!r.published && "Hidden", r.featured && r.status === "active" && "On the homepage"] }),
    fields: [
      { name: "partner_id", type: "partner", label: "Whose goal is it?", required: true },
      { name: "title", type: "text", label: "Goal name", required: true, max: 120 },
      { name: "why", type: "textarea", rows: 3, max: 500, label: "Why it matters" },
      { name: "price_note", type: "text", label: "Price note", max: 120, help: "Like “About $100 buys one round bale”." },
      { name: "bars", type: "bars", label: "What they need", help: "Numbers come from the shelter. Saving new “so far” numbers updates the date shown on the site." },
      { name: "donate_url", type: "url", label: "The shelter's donation page", help: "Until there's a link, the goal says “Donation link coming soon”." },
      { name: "photo_url", type: "photo", label: "Photo", folder: "goals", frame: "photo_frame", shapes: [{ a: 1, label: "On the goal" }] },
      { name: "status", type: "choice", label: "Status", options: [["active", "Active"], ["met", "Goal met 🎉"]], dflt: "active",
        onPick: (v, el) => { if (v === "met" && !el.met_on.value) el.met_on.value = today(); } },
      { name: "met_on", type: "date", label: "Date it was met", when: v => v.status === "met" },
      { name: "featured", type: "toggle", label: "Show on the homepage", help: "The homepage shows one goal: the first active one with this on.", when: v => v.status === "active" },
      SHOW, SORT,
    ],
    prepare(vals, row, patch) {
      const before = row?.bars || [], num = x => (x === null || x === undefined ? null : Number(x));
      const moved = vals.bars.some(b => { const o = before.find(x => x.id === b.id); return b.current !== null && (!o || num(o.current) !== b.current); })
        || before.some(o => o.current !== null && !vals.bars.some(b => b.id === o.id));
      if (moved) patch.figures_updated_at = today();
    },
    async afterSave(saved, vals, row) {
      const before = row?.bars || [], num = x => (x === null || x === undefined ? null : Number(x));
      for (const o of before) if (!vals.bars.some(b => b.id === o.id)) await api.drop("goal_bars", o.id);
      for (const b of vals.bars) {
        const data = { label: b.label, target: b.target, current: b.current, sort: b.sort };
        const o = b.id && before.find(x => x.id === b.id);
        if (!o) await api.add("goal_bars", { ...data, goal_id: saved.id });
        else if (o.label !== b.label || num(o.target) !== b.target || num(o.current) !== b.current || o.sort !== b.sort) await api.save("goal_bars", o.id, data);
      }
    },
  },
  events: {
    table: "events", title: "Events", one: "event", icon: "📅",
    intro: "Events disappear from the site by themselves the day after they happen.",
    query: "select=*,partner:partners(name)&order=starts_on.desc",
    titleOf: r => r.title,
    row: r => ({ title: r.title, emoji: "📅", sub: [nice(r.starts_on), r.time_text, r.partner?.name].filter(Boolean).join(" · "),
      flags: [!r.published && "Hidden", r.starts_on < today() && "Past"] }),
    fields: [
      { name: "title", type: "text", label: "What's happening", required: true, max: 150 },
      { name: "starts_on", type: "date", label: "Date", required: true },
      { name: "time_text", type: "text", label: "Time", max: 60, help: "Like “1 to 3 PM”." },
      { name: "place", type: "text", label: "Where", max: 150, help: "Public places only, like “At Willow Woods”. Never a home address." },
      { name: "link_url", type: "url", label: "Link for details or tickets" },
      { name: "partner_id", type: "partner", label: "Whose event is it?" },
      SHOW,
    ],
  },
  collabs: {
    table: "collabs", title: "Working together", one: "collaboration", icon: "🎨",
    intro: "What you've done, are doing and have planned with each rescue, like portraits or shelter treats. Shown under “Working together” on their card on the Rescues page, sorted into coming up, happening now and done by the dates.",
    query: "select=*,partner:partners(name)&order=starts_on.desc",
    titleOf: r => r.title,
    filters: [["all", "All"], ...WHEN],
    tokens: r => [collabWhen(r), r.published ? "" : "hidden"],
    row: r => ({ title: r.title, emoji: "🎨", photo: r.photo_url, frame: r.photo_frame, sub: [r.partner?.name, label(WHEN, collabWhen(r)), nice(r.starts_on)].filter(Boolean).join(" · "), flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "partner_id", type: "partner", label: "Which rescue or shelter?", required: true },
      { name: "title", type: "text", label: "What it is", required: true, max: 200, help: "Like “Holiday portraits of the adoptable dogs”." },
      { name: "kind", type: "text", label: "Kind", max: 60, suggest: ["Portraits", "Shelter treats", "Video series", "Event coverage", "Fundraiser", "Supply drive", "Coloring pages"] },
      { name: "starts_on", type: "date", label: "Starts", required: true },
      { name: "ongoing", type: "toggle", label: "Still going, with no end date yet" },
      { name: "ends_on", type: "date", label: "Ends", after: "starts_on", help: "Leave it empty for a one-day thing.", when: v => !v.ongoing },
      { name: "description", type: "textarea", rows: 4, max: 1000, label: "About it" },
      { name: "link_url", type: "url", label: "Link", help: "Like the video, the photos, or where to sign up." },
      { name: "photo_url", type: "photo", label: "Photo", folder: "collabs", frame: "photo_frame", shapes: [{ a: 1, label: "On the card" }] },
      SHOW, { ...SORT, help: "Lower numbers show first in each group." },
    ],
    prepare(vals, row, patch) { if (vals.ongoing && vals.ends_on) patch.ends_on = null; },
  },
  partners: {
    table: "partners", title: "Rescues and shelters", one: "rescue or shelter", icon: "🏡",
    intro: "An organization shows on the site once both switches are on: they've said yes, and “Show on the site”.",
    query: "select=*&order=sort.asc,name.asc",
    reorder: {},
    titleOf: r => r.name,
    noDelete: "Rescues can't be deleted here, because their goals would go with them. Turn off “Show on the site” to hide one.",
    row: r => ({ title: r.name, emoji: "🏡", sub: label(KINDS, r.kind), flags: [!(r.published && r.feature_ok) && "Hidden"] }),
    fields: [
      { name: "name", type: "text", label: "Full proper name", required: true, max: 150, help: "Their full official name, like “Virginia Beach Animal Care and Adoption Center”." },
      { name: "kind", type: "choice", label: "Type", options: KINDS, dflt: "rescue" },
      { name: "website_url", type: "url", label: "Their website" },
      { name: "adopt_url", type: "url", label: "Their adopt or foster page" },
      { name: "donate_url", type: "url", label: "Their donation page", help: "Donations always go straight to them." },
      { name: "mission", type: "textarea", rows: 3, max: 600, label: "Their mission", help: "Only in their own words, with their permission." },
      { name: "links", type: "rows", label: "More links", cols: LINK_COLS, add: "+ Add a link",
        help: "Shown on their card under “More from them”, like how they prefer donations, a wish list, or a program to highlight." },
      { name: "feature_ok", type: "toggle", label: "They've said yes to being featured", help: "Filming their animals, always with their consent, counts.", dflt: false },
      SHOW, SORT,
    ],
    beforeAdd: r => ({ ...r, slug: slugify(r.name) }),
  },
  sniffari: {
    table: "sniffari_programs", title: "Sniffari programs", short: "Programs", one: "day-out program", icon: "📋",
    intro: "Shelter day-out programs listed on Rescues on Sniffari.",
    query: "select=*&order=sort.asc",
    reorder: {},
    titleOf: r => r.program_name || r.shelter_name,
    row: r => ({ title: r.program_name || r.shelter_name, emoji: "🦮", sub: [r.shelter_name, r.city].filter(Boolean).join(" · "),
      flags: [!r.published && "Hidden", r.published && stale(r.checked_on, 90) && "!Check the details"] }),
    fields: [
      { name: "shelter_name", type: "text", label: "Shelter's full name", required: true, max: 150 },
      { name: "program_name", type: "text", label: "Program name", max: 120 },
      { name: "city", type: "text", label: "City", max: 60 },
      { name: "address", type: "text", label: "Shelter's public address", max: 160, help: "Public buildings only." },
      { name: "signup_url", type: "url", label: "Sign-up page" },
      { name: "links", type: "rows", label: "More links", cols: LINK_COLS, add: "+ Add a link", help: "Shown under the sign-up button, like a Friends group's page." },
      { name: "facts", type: "lines", label: "Quick facts", rows: 4, help: "One per line, like “Saturdays 9 AM to 1 PM” or “Ages 18+”." },
      { name: "tags", type: "tags", label: "Filters it shows under", options: TAGS,
        help: "“Sleepovers” is for programs where a dog can stay the night or a weekend. It also lists the program in the page's Sleepovers part, which stays hidden until a program has it." },
      { name: "checked_on", type: "date", label: "Details last checked", today: "Checked today", dflt: today },
      SHOW, SORT,
    ],
  },
  fosters: {
    table: "foster_programs", title: "Foster programs", one: "foster program", icon: "🛏️",
    intro: "The shelters' and rescues' foster programs, listed on the Foster page. The page counts how many are free to foster.",
    query: "select=*&order=sort.asc,shelter_name.asc",
    reorder: {},
    titleOf: r => r.program_name || r.shelter_name,
    filters: [["all", "All"], ...FOSTER_TAGS.slice(0, 3), ["hidden", "Hidden"]],
    tokens: r => [...(r.tags || []), r.published ? "" : "hidden"],
    row: r => ({ title: r.program_name || r.shelter_name, emoji: "🏠", sub: [r.program_name && r.shelter_name, r.city].filter(Boolean).join(" · "),
      flags: [!r.published && "Hidden", r.published && stale(r.checked_on, 90) && "!Check the details"] }),
    fields: [
      { name: "shelter_name", type: "text", label: "Shelter or rescue's full name", required: true, max: 150 },
      { name: "program_name", type: "text", label: "Program name", max: 120, help: "Like “Foster Program” or “Bottle Baby Fosters”." },
      { name: "city", type: "text", label: "City", max: 60 },
      { name: "signup_url", type: "url", label: "Their foster page", help: "Where people apply." },
      { name: "facts", type: "lines", label: "Quick facts", rows: 4, help: "One per line, like “Food, supplies and vet care provided” or “Ages 21+”." },
      { name: "tags", type: "tags", label: "Filters it shows under", options: FOSTER_TAGS, help: "“Free to foster” means the shelter covers the animal's care. The page counts these." },
      { name: "links", type: "rows", label: "More links", cols: LINK_COLS, add: "+ Add a link", help: "Like their foster handbook or an info session." },
      { name: "checked_on", type: "date", label: "Details last checked", today: "Checked today", dflt: today },
      SHOW, SORT,
    ],
  },
  adventures: {
    table: "adventures", title: "Our day outs", one: "day out", icon: "🦮",
    intro: "The day outs you go on, shown on Rescues on Sniffari: your write-up, videos, a photo gallery and the places you went. That part of the page stays hidden until there's one to show.",
    query: "select=*,partner:partners(name)&order=sort.asc,went_on.desc.nullslast",
    reorder: {},
    titleOf: r => r.title,
    row: r => ({ title: r.title, emoji: "🦮", photo: r.photos?.[0], frame: r.frames?.[r.photos?.[0]], sub: [r.went_on && nice(r.went_on), r.dogs].filter(Boolean).join(" · "), flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "title", type: "text", label: "Title", required: true, max: 200, help: "Like “Tyce's first beach day”." },
      { name: "went_on", type: "date", label: "The day you went" },
      { name: "dogs", type: "text", label: "The dogs who went", max: 200, help: "Like “Tyce and Zazu”." },
      { name: "partner_id", type: "partner", label: "Which shelter are they from?" },
      { name: "story", type: "textarea", rows: 8, max: 6000, label: "What you did", help: "Your write-up of the day. Leave a blank line between paragraphs." },
      { name: "videos", type: "rows", label: "Videos", add: "+ Add a video", bad: "Each video needs a link starting with https://",
        cols: [{ key: "title", label: "Title", max: 200, ph: "Beach day, part 1" }, { key: "url", label: "Link", url: true, need: true }],
        help: "YouTube videos play right on the page. Others, like TikTok, open where they were posted. Tap Share, then Copy link." },
      { name: "photos", type: "gallery", label: "Photos", folder: "day-outs", max: 40, frames: "frames",
        shapes: (v, i) => (i === 0 ? [{ a: 4 / 3, label: "The cover" }, { a: 1, label: "In the gallery" }] : [{ a: 1, label: "In the gallery" }]),
        help: "The first photo is the cover. Tap ⤢ on a photo to move or zoom it in its frame. Never photos of a home, or anything showing where someone lives." },
      { name: "businesses", type: "rows", label: "Places you went", add: "+ Add a place", bad: "Each place needs a name, and links need to start with https://",
        cols: [{ key: "name", label: "Name", max: 120, ph: "The Dog Bakery", need: true }, { key: "url", label: "Their website", url: true }],
        help: "Businesses and public places only, with a link to their website." },
      SHOW, { ...SORT, help: "Lower numbers show first; the ↑ ↓ arrows on the list set this for you. Day outs with the same number show newest first." },
    ],
  },
  videos: {
    table: "videos", title: "Day-out videos", short: "Videos", one: "day-out video", icon: "🎬",
    intro: "Videos of the dogs' day outs, shown on Rescues on Sniffari. That part of the page stays hidden until there's a video to show.",
    query: "select=*&order=sort.asc,posted_on.desc.nullslast,created_at.desc",
    reorder: {},
    titleOf: r => r.title,
    row: r => ({ title: r.title, emoji: "🎬", photo: r.photo_url, frame: r.photo_frame, sub: [r.posted_on && nice(r.posted_on), platform(r.url)].filter(Boolean).join(" · "), flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "title", type: "text", label: "Title", required: true, max: 200, help: "Like “Biscuit's first beach day”." },
      { name: "url", type: "url", label: "Link to the video", required: true, help: "From TikTok, Instagram, YouTube or Facebook: tap Share, then Copy link.", check: [/^https:\/\//, "Video links need to start with https://"] },
      { name: "posted_on", type: "date", label: "Date posted" },
      { name: "note", type: "textarea", rows: 2, max: 300, label: "Short note", help: "Shown under the title." },
      { name: "photo_url", type: "photo", label: "Cover photo", folder: "videos", frame: "photo_frame", shapes: [{ a: 16 / 10, label: "On the video" }] },
      SHOW, { ...SORT, help: "Lower numbers show first; the ↑ ↓ arrows on the list set this for you. Videos with the same number show newest first." },
    ],
  },
  places: {
    table: "places", title: "Dog-friendly places", one: "dog-friendly place", icon: "📍",
    intro: "Your picks for places to take a dog, and why, shown on Rescues on Sniffari. That part of the page stays hidden until there's a place to show.",
    query: "select=*&order=sort.asc,name.asc",
    reorder: {},
    titleOf: r => r.name,
    row: r => ({ title: r.name, emoji: "📍", photo: r.photo_url, frame: r.photo_frame, sub: r.area || "", flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "name", type: "text", label: "Name", required: true, max: 200 },
      { name: "area", type: "text", label: "Where", max: 100, help: "A city, or the public place itself. Never a private address." },
      { name: "why", type: "textarea", rows: 5, max: 1000, label: "Why you pick it" },
      { name: "link_url", type: "url", label: "Their website" },
      { name: "photo_url", type: "photo", label: "Photo", folder: "places", frame: "photo_frame", shapes: [{ a: 1, label: "On the card" }] },
      SHOW, SORT,
    ],
  },
  help: {
    table: "help_resources", title: "Help listings", one: "help listing", icon: "🤝",
    intro: "The help pages list these city by city, with buttons at the top to jump to each city, and each listing shows under its kind of help in its city's section. Help for pets shows on “Help keeping your pet”, wild animal help there and on the Wildlife page, and help for people (crisis lines, abuse at home, mental health, grieving a pet) on Caring for Yourself.",
    query: "select=*&order=category.asc,sort.asc,name.asc",
    // by kind of help, under a heading each, as the help pages list them; arrows move one within its kind
    reorder: { group: r => r.category, byFilter: true },
    sorts: [["kind", "By kind", (a, b) => HELPCATS.findIndex(c => c[0] === a.category) - HELPCATS.findIndex(c => c[0] === b.category) || (a.sort ?? 100) - (b.sort ?? 100) || byName(a, b), r => label(HELPCATS, r.category)],
      ["az", "A–Z", byName]],
    titleOf: r => r.name,
    filters: [["all", "All"], ...HELPCATS],
    tokens: r => [r.category, r.published ? "" : "hidden"],
    row: r => ({ title: r.name, emoji: "🤝", sub: [label(HELPCATS, r.category), citiesOf(r)].filter(Boolean).join(" · "),
      flags: [!r.published && "Hidden", r.published && !r.cities?.length && "!Pick its city", r.published && stale(r.checked_on, 180) && "!Check it's still running"] }),
    fields: [
      { name: "category", type: "choice", label: "What kind of help?", options: HELPCATS, dflt: "food" },
      { name: "kind", type: "text", label: "What kind it is", max: 40, suggest: ["Credit card", "Loan", "Payment plan", "Line of credit", "Dogs", "Cats", "Dogs and cats", "Cats and kittens", "Community cats"],
        help: "Shown as a label above the name. For credit cards and loans, so nobody mistakes them for free help, like “Credit card”. For rescues and apartments, the animals they take, like “Cats” or “Dogs and cats”.",
        when: v => ["financing", "rescues", "tnr", "breedhousing"].includes(v.category) },
      { name: "name", type: "text", label: "Name", required: true, max: 200 },
      { name: "description", type: "textarea", rows: 3, max: 600, label: "What they offer" },
      { name: "best_for", type: "textarea", rows: 2, max: 300, label: "Best used for", help: "Shown as “Best for: …”, like “Big vet bills you can pay off before the promo ends”.", when: v => v.category === "financing" },
      { name: "caution", type: "textarea", rows: 2, max: 400, label: "Caution", help: "Shown in a box with the listing, like “This is a credit card, not financial assistance.”" },
      { name: "link_url", type: "url", label: "Website" },
      { name: "more_url", type: "url", label: "Second link", help: "Optional, like their free resource library.", more: true },
      { name: "more_label", type: "text", label: "What the second link says", max: 80, help: "Like “Free pet care library”.", when: v => !!v.more_url, more: true },
      { name: "phone", type: "text", label: "Phone", max: 40, inputmode: "tel", help: "Extra words are fine, like “(757) 427-0071, option 1”. The call button uses the first number." },
      { name: "email", type: "text", label: "Email", max: 120, inputmode: "email", check: [/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "That doesn't look like an email address."] },
      { name: "cities", type: "tags", label: "Which city it's listed under", options: CITIES,
        help: "Pick one, or more if it helps more than one city. Smaller places go with the closest city: Williamsburg, Yorktown and Gloucester with Newport News, Poquoson with Hampton, Smithfield and Isle of Wight with Suffolk. Help you can get online, nationwide or statewide, or from somewhere outside the area, goes under Further Abroad.",
        validate: v => (v.length ? "" : "Pick at least one, so it shows on the site.") },
      { name: "area", type: "text", label: "Where", max: 100, help: "Shown with it, like “Smithfield”, “Online” or a public building's address. Never a private home, and never a wildlife rehab or release site. Leave it empty when it's just the city it's listed under." },
      { name: "checked_on", type: "date", label: "Last checked it's still running", today: "Checked today", dflt: today },
      SHOW, SORT,
    ],
  },
  situations: {
    table: "game_situations", title: "Go on Green", one: "situation", icon: "🚦",
    intro: "The situations in Go on Green, on the Animal Guardian Alliance page. Each one is shown in words with a picture of the animal, and a child picks a light. A round is 6, mixed up, from the child's level.",
    query: "select=*&order=level.asc,sort.asc",
    reorder: { group: r => r.level },
    filters: [["all", "All"], ["1", "Level 1"], ["2", "Level 2"], ["3", "Level 3"], ["hidden", "Hidden"]],
    tokens: r => [String(r.level), r.published ? "" : "hidden"],
    titleOf: r => r.situation,
    row: r => ({ title: r.situation, emoji: { green: "🟢", yellow: "🟡", red: "🔴" }[r.light], sub: `Level ${r.level} · ${label(LIGHT_CHOICES, r.light)}`, flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "level", type: "choice", label: "Level", options: LEVEL_CHOICES, dflt: 1, num: true },
      { name: "species", type: "choice", label: "Which animal?", options: GAME_SPECIES, dflt: "dog" },
      { name: "situation", type: "textarea", rows: 2, max: 300, label: "The situation", required: true, help: "In words, like “A dog sleeping curled up in his bed.”" },
      { name: "light", type: "choice", label: "The right light", options: LIGHT_CHOICES, dflt: "red" },
      { name: "why", type: "textarea", rows: 2, max: 400, label: "Why it's right", help: "Shown with the right answer." },
      { name: "green_line", type: "textarea", rows: 2, max: 300, label: "If they tap Green", help: "Praise if Green is right; if not, a gentle nudge that connects to how the child feels." },
      { name: "yellow_line", type: "textarea", rows: 2, max: 300, label: "If they tap Yellow", help: "Praise if Yellow is right; if not, a gentle nudge." },
      { name: "red_line", type: "textarea", rows: 2, max: 300, label: "If they tap Red", help: "Praise if Red is right; if not, a gentle nudge." },
      SHOW, SORT,
    ],
  },
  scenarios: {
    table: "game_scenarios", title: "What Would You Do?", short: "Scenarios", one: "scenario", icon: "🧭",
    intro: "The scenario game on the Animal Guardian Alliance page, for ages 8 to 12, in Matching's spot while Matching is on the shelf. Each scenario is a situation in words and the best thing to do. A round is 5, in your order, new ones first. The game shows on the site once 3 scenarios are on.",
    query: "select=*&order=level.asc,sort.asc",
    reorder: { group: r => r.level },
    filters: [["all", "All"], ...SC_TOPICS, ["hidden", "Hidden"]],
    tokens: r => [r.topic, r.published ? "" : "hidden"],
    titleOf: r => r.scenario,
    row: r => ({ title: r.scenario, emoji: SC_ICONS[r.topic] || "🧭", sub: `Level ${r.level} · ${label(SC_TOPICS, r.topic)}`, flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "level", type: "choice", label: "Level", options: LEVEL_CHOICES, dflt: 1, num: true },
      { name: "topic", type: "choice", label: "What's it about?", options: SC_TOPICS, dflt: "pets" },
      { name: "scenario", type: "textarea", rows: 4, max: 800, label: "What's happening", required: true,
        help: "The situation, in words an 8 to 12 year old reads easily, like “You find a baby bird on the sidewalk, and there's no nest in sight.”" },
      { name: "question", type: "text", max: 300, label: "The question", help: "Optional. Leave it empty for “What would you do?”" },
      { name: "choices", type: "lines", rows: 4, label: "The answers to pick from", help: "One answer per line, 2 to 5 of them.",
        validate: v => (v.length < 2 || v.length > 5 ? "Add between 2 and 5 answers, one per line." : "") },
      { name: "answer", type: "number", label: "Which one is best?", dflt: 1, help: "Its line number: 1 for the first answer, 2 for the second, and so on.",
        validate: (v, vals) => (!(v >= 1 && v <= (vals.choices || []).length) ? "Pick the line number of the best answer." : "") },
      // a box for each wrong answer (the best one has none), shown as the answers are typed in
      ...[1, 2, 3, 4, 5].map(n => ({ name: `line_${n}`, type: "textarea", rows: 2, max: 400, label: `If they pick answer ${n} (${"ABCDE"[n - 1]})`,
        help: "What the game says before they try again. Gentle, and it's fine to end with a question to think about.", when: v => (v.choices || []).length >= n && v.answer !== n })),
      { name: "hint", type: "textarea", rows: 2, max: 400, label: "Hint after a wrong answer", help: "Optional. Shown after a wrong answer that has no line of its own above.", more: true },
      { name: "why", type: "textarea", rows: 3, max: 600, label: "Why it's best", help: "Shown with the answer, whether they got it or not." },
      { name: "reward", type: "textarea", rows: 2, max: 400, label: "When they get it right", help: "Optional. Your well-done line, shown before why it's best." },
      { ...SHOW, dflt: false, help: "Starts off, so nothing shows until you're happy with it (and it's been checked, if you're having it checked). The game shows on the site once 3 scenarios are on." },
      SORT,
    ],
  },
  pairs: {
    table: "match_pairs", title: "Matching pairs", short: "Matching", one: "pair", icon: "🃏", canAdd: true,
    intro: "The cards in Matching. Matching is on the shelf for now: its card isn't on the Animal Guardian Alliance page until 2 pairs are on, and then it comes back by itself. Each pair is one photo shown on two cards; a match asks what the animal is telling us. A pair only shows once it has a photo and “Show on the site” is on.",
    query: "select=*&order=level.asc,sort.asc",
    // photos sent through the Send a Photo page, waiting for a look, above the pairs (none of them are on the site)
    load: () => api.list("game_photo_submissions", "select=id,image_path,pair_title,credit,created_at&order=created_at.asc"),
    above: (rows, waiting) => gamePhotosWaiting(waiting),
    ready: () => inboxThumbs(),
    listHeading: "The pairs",
    reorder: { group: r => r.level },
    filters: [["all", "All"], ["1", "Level 1"], ["2", "Level 2"], ["3", "Level 3"], ["nophoto", "Needs a photo"], ["wanted", "Asking for photos"], ["hidden", "Hidden"]],
    tokens: r => [String(r.level), r.photo_url ? "" : "nophoto", r.wanted && !r.photo_url ? "wanted" : "", r.published ? "" : "hidden"],
    titleOf: r => r.title,
    row: r => ({ title: r.title, emoji: "🃏", photo: r.photo_url, frame: r.photo_frame, sub: [`Level ${r.level}`, r.species].filter(Boolean).join(" · "),
      flags: [!r.published && "Hidden", !r.photo_url && "!Needs a photo", !r.photo_url && r.wanted && "On Send a Photo", r.photo_url && !r.cue && "Needs “what to notice”"] }),
    fields: [
      { name: "level", type: "choice", label: "Level", options: LEVEL_CHOICES, dflt: 1, num: true },
      { name: "title", type: "text", label: "Name of the behavior", required: true, max: 120, help: "Like “The Play Bow”." },
      { name: "species", type: "text", label: "Which animal?", max: 40, help: "Like Dog, Cat or Goldfish." },
      { name: "photo_url", type: "photo", label: "The photo", folder: "games", frame: "photo_frame", shapes: [{ a: 1, label: "On the card" }],
        help: "The photo with your cue arrows drawn on it, square, at least 800 pixels wide. No words on it: those show when the pair is matched." },
      { name: "photo_credit", type: "text", max: 80, label: "Photo by", help: "Only for a photo someone sent through Send a Photo who asked to be credited: type the name exactly as they gave it. It shows under the photo in the game and in the thank-you list on the Send a Photo page. Leave it empty for any other photo." },
      { name: "wanted", type: "toggle", label: "Ask for photos of this", help: "While it has no photo, the Send a Photo page lists it, so visitors can send one in. What they send is never shown on the site: it waits at the top of Matching for you to look at." },
      { name: "tile", type: "textarea", rows: 2, max: 400, label: "What's in the photo", help: "Read out for people who can't see it." },
      { name: "cue", type: "text", max: 300, label: "What to notice", help: "The cue your arrow points to, like “Ears pinned back: she's scared.”" },
      { name: "question", type: "textarea", rows: 2, max: 400, label: "The question on a match", required: true },
      { name: "choices", type: "lines", rows: 4, label: "The answers to pick from", help: "One answer per line, 2 to 5 of them.",
        validate: v => (v.length < 2 || v.length > 5 ? "Add between 2 and 5 answers, one per line." : "") },
      { name: "answer", type: "number", label: "Which one is right?", dflt: 1, help: "Its line number: 1 for the first answer, 2 for the second, and so on.",
        validate: (v, vals) => (!(v >= 1 && v <= (vals.choices || []).length) ? "Pick the line number of the right answer." : "") },
      { name: "reward", type: "textarea", rows: 2, max: 500, label: "When they get it right", help: "Also shown, gently, when they don't." },
      SHOW, SORT,
    ],
  },
  questions: {
    table: "game_questions", title: "Game questions", short: "Questions", one: "question", icon: "❓",
    intro: "The question bank, easy to hard. The level quizzes use it, and so do the bones in Go on Green and Baby Steps.",
    query: "select=*&order=level.asc,sort.asc",
    reorder: { group: r => r.level },
    filters: [["all", "All"], ["1", "Level 1"], ["2", "Level 2"], ["3", "Level 3"], ["hidden", "Hidden"]],
    tokens: r => [String(r.level), r.published ? "" : "hidden"],
    titleOf: r => r.question,
    row: r => ({ title: r.question, emoji: "❓", sub: `Level ${r.level} · ${label(QUESTION_KINDS, r.kind)}`, flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "level", type: "choice", label: "Level", options: LEVEL_CHOICES, dflt: 1, num: true },
      { name: "kind", type: "choice", label: "Kind of question", options: QUESTION_KINDS, dflt: "mc" },
      { name: "question", type: "textarea", rows: 2, max: 500, label: "The question", required: true },
      { name: "choices", type: "lines", rows: 4, label: "The answers to pick from", help: "One answer per line, 2 to 5 of them. For true or false, write True and False.",
        validate: v => (v.length < 2 || v.length > 5 ? "Add between 2 and 5 answers, one per line." : "") },
      { name: "answer", type: "number", label: "Which one is right?", dflt: 1, help: "Its line number: 1 for the first answer, 2 for the second, and so on.",
        validate: (v, vals) => (!(v >= 1 && v <= (vals.choices || []).length) ? "Pick the line number of the right answer." : "") },
      { name: "hint", type: "textarea", rows: 2, max: 400, label: "Hint after a wrong answer", help: "Optional. Shown before they try again." },
      { name: "why", type: "textarea", rows: 2, max: 500, label: "Why it's right", help: "Optional. Shown with the answer." },
      { name: "reward", type: "textarea", rows: 2, max: 400, label: "When they get it right", help: "Optional. Your well-done line." },
      SHOW, SORT,
    ],
  },
  gameart: {
    table: "game_art", title: "Game pictures", short: "Pictures", one: "picture", icon: "🎨",
    intro: "Your pictures for the games: the animals in Go on Green and Baby Steps, the bones and the food bowl. Add as many of each as you like; the games pick one. With none, they use simple emoji pictures.",
    query: "select=*&order=kind.asc,sort.asc",
    reorder: { group: r => r.kind },
    titleOf: r => r.photo_alt || label(ART_KINDS, r.kind),
    row: r => ({ title: label(ART_KINDS, r.kind), photo: r.photo_url, sub: r.photo_alt || "", flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "kind", type: "choice", label: "What is it?", options: ART_KINDS, dflt: "dog" },
      { name: "photo_url", type: "photo", label: "The picture", folder: "games", alpha: true, required: true,
        help: "A PNG with a see-through background looks best on the games' colors." },
      { name: "photo_alt", type: "text", max: 300, label: "What's in it", help: "A few words for people who can't see it, like “A golden puppy sitting”." },
      SHOW, SORT,
    ],
  },
  checks: {
    table: "checked_by", title: "Checked by", one: "credit", icon: "✔️",
    intro: "Credits for the people or businesses who checked part of the Alliance for you, like a trainer who reviewed a game. Each one shows as “Checked by …”: under that game's card, or at the top of the Alliance page for the whole page. Add someone only once they've agreed to be named.",
    query: "select=*&order=place.asc,sort.asc,name.asc",
    reorder: { group: r => r.place },
    titleOf: r => r.name,
    row: r => ({ title: r.name, emoji: "✔️", sub: [label(CHECK_PLACES, r.place), r.place === "aga" ? r.note : ""].filter(Boolean).join(" · "), flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "place", type: "choice", label: "What did they check?", options: CHECK_PLACES, dflt: "sc" },
      { name: "name", type: "text", label: "Their name or business", required: true, max: 120, help: "Exactly as they'd like it shown." },
      { name: "link_url", type: "url", label: "Link to them", help: "Optional. Their website or page.", check: [/^https:\/\//, "Links need to start with https://"] },
      { name: "note", type: "text", label: "What they checked", max: 200, help: "Optional. Shown in brackets after their name, like “the dog safety scenarios”.", when: v => v.place === "aga" },
      SHOW, SORT,
    ],
  },
  fanart: {
    table: "fanart", title: "Fan art", one: "piece of fan art", icon: "🖌️", canAdd: true,
    intro: "The Fan Art page: art people have made, each credited the way the artist asked. Art sent through the page's form waits here until you approve it.",
    query: "select=*&order=sort.asc,created_at.desc",
    reorder: {},
    // art sent through the form, waiting for a look, above what's on the page
    load: () => api.list("fanart_submissions", "select=id,image_path,title,credit,created_at&order=created_at.asc"),
    above: (rows, waiting) => fanartWaiting(waiting),
    ready: () => inboxThumbs(),
    listHeading: "On the Fan Art page",
    titleOf: r => r.title || `By ${r.credit}`,
    row: r => ({ title: r.title || "Untitled", emoji: "🖌️", photo: r.photo_url, sub: `By ${r.credit}`, flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "photo_url", type: "photo", label: "The art", folder: "fanart", required: true },
      { name: "photo_alt", type: "text", label: "What's in it", required: true, max: 300,
        help: "A few words for people who can't see it, like “A drawing of Tyce running on the beach”." },
      { name: "credit", type: "text", label: "Credit", required: true, max: 80,
        help: "The artist, exactly as they asked to be credited. For kids, a first name or nickname only." },
      { name: "credit_url", type: "url", label: "Link to the artist's page", help: "Optional. Where people can see more of their art.",
        check: [/^https:\/\//, "Links need to start with https://"] },
      { name: "title", type: "text", label: "Title", max: 120, help: "Optional. What the artist called it." },
      SHOW, { ...SORT, help: "Lower numbers show first; the ↑ ↓ arrows on the list set this for you. Art with the same number shows newest first." },
    ],
  },
  supporters: {
    table: "supporters", title: "Supporters", one: "supporter", icon: "💜",
    intro: "Patreon supporters on the Supporters page. Add someone only once they've said they'd like their name there, and the way they'd like it shown.",
    query: "select=*&order=sort.asc,name.asc",
    reorder: {},
    titleOf: r => r.name,
    row: r => ({ title: r.name, emoji: "💜", sub: r.tier || "", flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "name", type: "text", label: "Name to show", required: true, max: 80, help: "Exactly as they'd like it, like a first name, a nickname or their Patreon name." },
      { name: "tier", type: "text", label: "Tier", max: 40, help: "Optional. Their Patreon tier, if they'd like it shown." },
      SHOW, { ...SORT, help: "Lower numbers show first; the ↑ ↓ arrows on the list set this for you. Names with the same number show A to Z." },
    ],
  },
  photos: {
    table: "page_photos", title: "Photos", one: "photo", icon: "🖼️",
    intro: "Pick a page to open it on the site with its photo buttons showing: “＋ Add a photo here” at every spot, and a button on each photo to change or hide it.",
    // the screen opens with the pages to pick from and the spots still waiting for a photo; what's saved is listed under them
    above: rows => photosAbove(rows),
    listHeading: "Photos you've added or changed",
    query: "select=*&order=page.asc,sort.asc,created_at.asc",
    titleOf: r => `${pageTitle(r.page) || r.page}: ${r.layout === "swap" ? (r.photos?.length ? "a changed photo" : "a hidden photo") : "a photo"}`,
    row: r => ({ title: pageTitle(r.page) || r.page, emoji: "🖼️", photo: r.photos?.[0]?.url, frame: PP.frame(r.photos?.[0]),
      sub: [spotName(r), r.layout === "swap" ? (r.photos?.length ? "Changed" : "Hidden from the page") : label(LOOKS, r.layout)].filter(Boolean).join(" · "),
      flags: [!r.published && "Hidden", !spotName(r) && "!Needs a new spot"] }),
    fields: [
      { name: "page", type: "select", label: "Which page?", options: () => PAGES, required: true, placeholder: "Pick a page…" },
      { name: "spot", type: "select", label: "Where on the page?", options: v => spotsOf(v.page), dependsOn: "page", required: true, placeholder: "Pick a spot…",
        missing: "A spot that isn't on the page any more: pick a new one",
        help: "It's easiest from the page itself: open it while you're signed in, tap ✎ Edit, then “📷 Photos on this page”.",
        validate: (v, vals) => (v && !spotsOf(vals.page).some(s => s.k === v) ? "That spot isn't on the page any more. Pick a new one." : "") },
      { name: "layout", type: "choice", label: "How should it look?", options: LOOKS, dflt: "full", pictures: true, when: v => !isSwap(v),
        help: "On phones, every photo shows full width, above or below the words." },
      { name: "shape", type: "choice", label: "Shape", options: SHAPE_CHOICES, dflt: "original", pictures: true, when: v => !isSwap(v) && ["full", "small", "left", "right"].includes(v.layout),
        help: "Cut it to a shape, then tap ⤢ on the photo to choose what shows." },
      { name: "photos", type: "gallery", alt: true, label: "Photo", max: 12, folder: v => `pages/${v.page || "other"}`,
        shapes: v => (isSwap(v) ? [{ a: picOf(v)?.a || 0, label: "Where it shows" }]
          : v.layout === "row" ? [{ a: 1, label: "In the row" }]
          : v.layout === "montage" ? [{ a: 1, label: "In the montage" }]
          : v.layout === "banner" ? [{ a: 3, label: "On a computer" }, { a: 2, label: "On a phone" }]
          : [{ a: PP.SHAPES[v.shape] || 0, label: "On the page" }]),
        current: v => (isSwap(v) ? picOf(v) : null), // a photo that came with the site can be reframed without replacing it
        help: "Add a short description for each one, for people who can't see it. Tap ⤢ on a photo to move or zoom it in its frame. Never photos of a home, or anything showing where someone lives. To hide a photo that's already on the page, pick it under “Where on the page?” and leave this empty.",
        validate: (list, v) => isSwap(v)
          ? (list.length > 1 ? "Pick just one photo to put in its place." : !list.length && picOf(v) && !picOf(v).src ? "Add a photo to put here." : "")
          : !list.length ? "Add a photo."
          : !PP.MANY.includes(v.layout) && list.length > 1 ? "This look shows one photo. To show several, pick “A row of photos” or “A photo montage”." : "" },
      { name: "caption", type: "text", label: "Caption", max: 300, when: v => !isSwap(v), help: "Optional. Shown under the photo." },
      SHOW, { ...SORT, help: "When there are a few photos in the same spot, lower numbers show first." },
    ],
    // a photo already on the page is changed, not added; nothing to pick for how it looks
    prepare: (v, row, patch) => {
      const want = isSwap(v) ? "swap" : v.layout || "full";
      if (!row || row.layout !== want) patch.layout = want; else delete patch.layout;
      if (isSwap(v) && (!row || row.caption)) patch.caption = null;
    },
  },
  sections: {
    table: "page_sections", title: "Sections", one: "section", icon: "🧩", canAdd: true,
    intro: "Whole new sections on any page, each with a heading, your words, a photo and buttons if you like. Pick a page to open it on the site with “＋ Add a section here” at every place one can go.",
    above: rows => sectionsAbove(rows),
    listHeading: "Sections you've added",
    query: "select=*&order=page.asc,sort.asc,created_at.asc",
    titleOf: r => r.heading,
    row: r => ({ title: r.heading, emoji: "🧩", photo: r.photo_url, frame: r.photo_frame, sub: [label(SEC_PAGES, r.page), slotName(r)].filter(Boolean).join(" · "),
      flags: [!r.published && "Hidden", !slotName(r) && "!Needs a new place"] }),
    fields: [
      { name: "page", type: "select", label: "Which page?", options: () => SEC_PAGES, required: true, placeholder: "Pick a page…" },
      { name: "spot", type: "select", label: "Where on the page?", options: v => slotsOf(v.page), dependsOn: "page", required: true, placeholder: "Pick a place…",
        missing: "A place that isn't on the page any more: pick a new one",
        help: "It's easiest from the page itself: open it while you're signed in, tap ✎ Edit, then “＋ Sections on this page”.",
        validate: (v, vals) => (v && !slotsOf(vals.page).some(s => s.k === v) ? "That place isn't on the page any more. Pick a new one." : "") },
      { name: "eyebrow", type: "text", label: "Small label above the heading", max: 60, help: "Optional. A few words shown small, above the heading, like “In the works”." },
      { name: "heading", type: "text", label: "Heading", required: true, max: 200, help: "Like “Getting the yard ready for at-home Sniffaris”." },
      { name: "body", type: "textarea", rows: 10, max: 10000, label: "The words", help: "Leave a blank line between paragraphs. To add a smaller heading, start a line with ## and a space, like “## What's next”." },
      { name: "photo_url", type: "photo", label: "Photo", folder: "sections", frame: "photo_frame", shapes: [{ a: 0, label: "On the page" }],
        help: "Optional. Shown beside the words. Never photos of a home or yard, or anything showing where someone lives." },
      { name: "photo_alt", type: "text", label: "What's in the photo", max: 300, when: v => !!v.photo_url,
        help: "A few words for people who can't see it, like “Rocket sniffing a new digging box”.",
        validate: (v, vals) => (vals.photo_url && !v ? "Add a short description of the photo, for people who can't see it." : "") },
      { name: "photo_side", type: "choice", label: "Which side is the photo on?", options: SIDES, dflt: "right", when: v => !!v.photo_url,
        help: "On phones, a photo on the right goes under the words and one on the left goes above them." },
      { name: "links", type: "rows", label: "Buttons", add: "+ Add a button", bad: "Each button needs what it says and a link starting with https://",
        cols: [{ key: "label", label: "What it says", max: 80, ph: "See the day-out programs", need: true }, { key: "url", label: "Link", url: true, need: true }],
        validate: v => (v.length > 6 ? "A section can have up to 6 buttons." : ""),
        help: "Optional. Buttons under the words. Links to other pages of this site open in the same tab; anywhere else opens in a new one." },
      SHOW, { ...SORT, help: "When there are a few sections in the same place, lower numbers show first." },
    ],
  },
  memorials: {
    table: "memorials", title: "A Place for the Lost", short: "Memorial wall", one: "memorial", icon: "🕯️", canAdd: true,
    find: "the memorials",
    intro: "The memorial wall on A Place for the Lost. Your own animals sit at the top of the page, beside your words; the ones visitors send go on the wall below, but only once you approve them. The page isn't in the menu yet, so only people with its link can find it.",
    query: "select=*&order=ours.desc,sort.asc,created_at.desc",
    reorder: { group: r => (r.ours ? "ours" : "wall") },
    // memorials sent through the page's form, waiting for you, above what's on the wall
    load: () => api.list("memorial_submissions", "select=id,image_path,name,held,created_at&order=created_at.asc"),
    above: (rows, waiting) => memorialsWaiting(waiting),
    ready: () => inboxThumbs(),
    listHeading: "On the page",
    titleOf: r => r.name,
    row: r => ({ title: r.name, emoji: "🕯️", photo: r.photo_url, sub: r.ours ? "One of ours, at the top" : "On the wall", flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "ours", type: "toggle", label: "One of ours", dflt: true,
        help: "Ours sit at the top of the page, beside your words. Turn this off for one a visitor sent, so it goes on the wall." },
      { name: "photo_url", type: "photo", label: "Photo", folder: "memorials", required: true,
        help: "Never photos of a home or yard, or anything showing where someone lives." },
      { name: "photo_alt", type: "text", label: "What's in the photo", required: true, max: 300,
        help: "A few words for people who can't see it, like “Biscuit asleep in a sunny spot”." },
      { name: "name", type: "text", label: "Their name", required: true, max: 80 },
      { name: "story", type: "textarea", rows: 6, max: 3000, label: "Their story",
        help: "For your own, a short line is plenty. Leave a blank line between paragraphs. The card shows the start of it, and “Read more” shows the rest." },
      SHOW, { ...SORT, help: "Lower numbers show first; the ↑ ↓ arrows on the list set this for you. Ones with the same number show newest first." },
    ],
  },
  lostlinks: {
    table: "memorial_links", title: "Grief links and books", one: "link or book", icon: "📚", canAdd: true,
    intro: "The grief support links and the books for children on A Place for the Lost. Only the ones with “Show on the site” turned on are on the page. The links that came with the page start hidden, for you to pick from; each was checked on December 24, 2026. The books section only shows once there's a book in it.",
    query: "select=*&order=kind.desc,sort.asc,created_at.asc",
    reorder: { group: r => r.kind },
    titleOf: r => r.title,
    row: r => ({ title: r.title, emoji: r.kind === "book" ? "📖" : "💚", photo: r.photo_url, sub: [r.kind === "book" ? "Book for children" : "Grief support", r.by].filter(Boolean).join(" · "), flags: [!r.published && "Hidden"] }),
    fields: [
      { name: "kind", type: "choice", label: "What is it?", options: [["grief", "Grief support"], ["book", "A book for children"]], dflt: "grief" },
      { name: "title", type: "text", label: "Its name, or the book's title", required: true, max: 200 },
      { name: "by", type: "text", label: "Who runs it, or who wrote it", max: 200, help: "Optional. Like “Tufts Cummings School of Veterinary Medicine”, or the author's name." },
      { name: "url", type: "url", label: "Link", help: "Optional. For a book, a page about it, like the publisher's or the library's.",
        check: [/^https:\/\//, "Links need to start with https://"] },
      { name: "phone", type: "text", label: "Phone number", max: 80, when: v => v.kind !== "book",
        help: "Optional. Just the number, like 508-839-7966, so it can be tapped to call. Put the hours in the note." },
      { name: "note", type: "textarea", rows: 3, max: 400, label: "A short note", help: "Optional. Like when to call, or who the book is good for." },
      { name: "photo_url", type: "photo", label: "The book's cover", folder: "memorial-books", when: v => v.kind === "book",
        help: "Optional. Only a cover you're allowed to show, like one the publisher offers for this. Without one, a little book picture shows instead." },
      { name: "photo_alt", type: "text", label: "What's on the cover", max: 300, when: v => v.kind === "book" && !!v.photo_url,
        help: "A few words for people who can't see it." },
      SHOW, { ...SORT, help: "Lower numbers show first; the ↑ ↓ arrows on the list set this for you." },
    ],
  },
};
for (const S of Object.values(SECTIONS)) S.fields.splice(S.fields.indexOf(SHOW) + 1, 0, LIVE);

/* ---------- screens ---------- */
let dirty = false;
function render(html) {
  app.innerHTML = html;
  const hd = $("h1", app);
  if (hd) { hd.tabIndex = -1; hd.focus({ preventScroll: true }); }
  scrollTo(0, 0);
}
const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };

const decode = s => { try { return decodeURIComponent(s); } catch { return ""; } };
async function route() {
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const [sec, id] = path.split("/").map(decode), params = new URLSearchParams(query);
  dirty = false;
  $("#signout").hidden = !session;
  if (!session) return showSignIn();
  try {
    if (!(await amEditor())) return showNotEditor();
    if (!sec) return await showHome();
    if (sec === "messages") return await showMessages(id || "new");
    if (sec === "reactions") return await showReactions(id || "new");
    if (sec === "text") return await showText(id);
    if (sec === "deleted") return await showDeleted();
    if (sec === "visitors") return await showVisitors(id || "7");
    if (sec === "scheduled") return await showScheduled();
    if (sec === "settings") return await showSettings();
    if (sec === "montage") return await showMontage();
    if (sec === "fanart-review") return await showFanartReview(id);
    if (sec === "gamephoto") return await showGamePhoto(id);
    if (sec === "memorial-review") return await showMemorialReview(id);
    if (sec === "lostwords") return await showLostWords(id || "new");
    if (!SECTIONS[sec]) return go("#/");
    return id ? await showForm(sec, id, params) : await showList(sec);
  } catch (e) {
    if (e instanceof SignedOut) return showSignIn("You've been signed out. Please sign in again.");
    render(`<h1>Something went wrong</h1><p class="note bad">${h(e.message)}</p><div class="btns"><a class="btn royal" href="#/">Back to the start</a></div>`);
  }
}

function showSignIn(msg) {
  $("#signout").hidden = true;
  render(`<div class="card signin">
    <h1>Sign in to edit the site</h1>
    <form class="form" id="signin" novalidate>
      <label>Email<input type="email" name="email" autocomplete="username" inputmode="email" required></label>
      <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="btn royal" type="submit">Sign in</button>
      <p class="formmsg err-msg" role="alert">${h(msg || "")}</p>
    </form>
    <p class="small">Forgot your password? It can be reset in the Supabase dashboard, under Authentication → Users.</p>
  </div>`);
  const f = $("#signin");
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const email = f.elements.email.value.trim(), password = f.elements.password.value, out = $(".formmsg", f), btn = $("button", f);
    if (!email || !password) { out.textContent = "Please enter your email and password."; return; }
    btn.disabled = true; btn.textContent = "Signing in…"; out.textContent = "";
    try {
      keep(await authCall("token?grant_type=password", { email, password }));
      editorCheck = null;
      route(); // to wherever the page was opened, like a photo spot from the site
    } catch (err) {
      out.textContent = err.code === "email_not_confirmed" ? "This account hasn't been confirmed yet. Confirm it in Supabase under Authentication → Users."
        : err.status === 400 || err.code === "invalid_credentials" ? "That email and password don't match. Please try again."
        : err.status === 429 ? "Too many tries. Please wait a minute and try again." : err.message;
      btn.disabled = false; btn.textContent = "Sign in";
    }
  });
}

function showNotEditor() {
  render(`<div class="card"><h1>Not on the editor list yet</h1>
    <p>You're signed in as <b>${h(session?.email)}</b>, but this account isn't on the editor list. Ask whoever set up the site to add it.</p>
    <div class="btns"><button class="btn royal" type="button" data-act="signout">Sign out</button></div></div>`);
}

async function showHome() {
  const now = encodeURIComponent(new Date().toISOString());
  const [msgs, animals, goals, progs, help, events, week, videos, places, collabs, fosters, advs, pics, posts, coming, fanart, fanWaiting, supporters, gameWaiting, secs, broken, vidWaiting, memWaiting, lostWords, memorials, lostLinks] = await Promise.all([
    api.list("messages", "select=id&handled=is.false"),
    api.list("animals", "select=id,name,status,published,checked_on"),
    api.list("goals", "select=id,title,status,published,figures_updated_at,bars:goal_bars(id)"),
    api.list("sniffari_programs", "select=id,program_name,shelter_name,published,checked_on"),
    api.list("help_resources", "select=id,name,published,checked_on,cities"),
    api.list("events", `select=id&starts_on=gte.${today()}`),
    db("POST", "rpc/visitor_summary", { p_days: 7 }).catch(e => { if (e instanceof SignedOut) throw e; return null; }),
    api.list("videos", "select=id"),
    api.list("places", "select=id"),
    api.list("collabs", "select=id"),
    api.list("foster_programs", "select=id,program_name,shelter_name,published,checked_on"),
    api.list("adventures", "select=id"),
    api.list("page_photos", "select=id,page,spot,layout,photos,published"),
    api.list("articles", "select=id"),
    Promise.all(Object.values(SECTIONS).map(S => api.list(S.table, `select=id&published=is.true&publish_at=gt.${now}`))),
    api.list("fanart", "select=id"),
    api.list("fanart_submissions", "select=id"),
    api.list("supporters", "select=id"),
    api.list("game_photo_submissions", "select=id"),
    api.list("page_sections", "select=id,page,spot,heading,published"),
    db("POST", "rpc/broken_links", {}).catch(e => { if (e instanceof SignedOut) throw e; return []; }),
    api.list("video_submissions", "select=id&handled=is.false"),
    api.list("memorial_submissions", "select=id,held"),
    api.list("memorial_comments", "select=id&approved=is.false&held=is.false"),
    api.list("memorials", "select=id"),
    api.list("memorial_links", "select=id,published"),
  ]);
  const soon = coming.flat().length;
  const todo = [];
  if (msgs.length) todo.push(`<li><b>${plural(msgs.length, "new message")}</b><div class="btns"><a class="btn royal sm" href="#/messages">Read ${msgs.length === 1 ? "it" : "them"}</a></div></li>`);
  if (fanWaiting.length) todo.push(`<li><b>${plural(fanWaiting.length, "new piece", "new pieces")} of fan art</b><small>Sent through the Fan Art page. Nothing shows until you approve it.</small>
    <div class="btns"><a class="btn royal sm" href="#/fanart">Look at ${fanWaiting.length === 1 ? "it" : "them"}</a></div></li>`);
  if (vidWaiting.length) todo.push(`<li><b>${plural(vidWaiting.length, "video")} sent for reactions</b><small>From the Send a Video page. Only editors can see them.</small>
    <div class="btns"><a class="btn royal sm" href="#/reactions">Look at ${vidWaiting.length === 1 ? "it" : "them"}</a></div></li>`);
  const memNew = memWaiting.filter(m => !m.held).length;
  if (memNew) todo.push(`<li><b>${plural(memNew, "memorial")} waiting for you</b><small>Sent on A Place for the Lost. Nothing shows until you approve it.</small>
    <div class="btns"><a class="btn royal sm" href="#/memorials">Look at ${memNew === 1 ? "it" : "them"}</a></div></li>`);
  if (lostWords.length) todo.push(`<li><b>${plural(lostWords.length, "memorial comment")} waiting for you</b><small>Left for the animals on A Place for the Lost. Nothing shows until you approve it.</small>
    <div class="btns"><a class="btn royal sm" href="#/lostwords">Read ${lostWords.length === 1 ? "it" : "them"}</a></div></li>`);
  if (gameWaiting.length) todo.push(`<li><b>${plural(gameWaiting.length, "photo")} sent for the games</b><small>From the Send a Photo page. None of them show on the site.</small>
    <div class="btns"><a class="btn royal sm" href="#/pairs">Look at ${gameWaiting.length === 1 ? "it" : "them"}</a></div></li>`);
  for (const a of animals.filter(a => a.status === "looking" && a.published && stale(a.checked_on, 21)).sort((x, y) => (x.checked_on || "").localeCompare(y.checked_on || ""))) {
    const d = daysAgo(a.checked_on);
    todo.push(`<li><b>${h(a.name)}: still available?</b><small>${d === null ? "Never checked." : d >= 28 ? `Hidden from the site until re-checked. Last checked ${h(nice(a.checked_on))}.` : `Last checked ${h(nice(a.checked_on))}. Hides itself after 4 weeks.`}</small>
      <div class="btns"><button class="btn royal sm" type="button" data-act="checked" data-t="animals" data-id="${h(a.id)}">Still available</button><button class="btn ghost sm" type="button" data-act="adopted" data-id="${h(a.id)}">Adopted!</button><a class="btn ghost sm" href="#/animals/${h(a.id)}">Open</a></div></li>`);
  }
  for (const g of goals.filter(g => g.status === "active" && g.published && g.bars.length && stale(g.figures_updated_at, 12))) {
    todo.push(`<li><b>${h(g.title)}: new numbers?</b><small>${g.figures_updated_at ? `The numbers are from ${h(nice(g.figures_updated_at))}. After 14 days the site says an update is coming.` : "No numbers from the shelter yet."}</small>
      <div class="btns"><a class="btn royal sm" href="#/goals/${h(g.id)}">Update numbers</a></div></li>`);
  }
  for (const p of progs.filter(p => p.published && stale(p.checked_on, 90))) {
    todo.push(`<li><b>${h(p.program_name || p.shelter_name)}: details still right?</b><small>${p.checked_on ? `Last checked ${h(nice(p.checked_on))}.` : "Never checked."}</small>
      <div class="btns"><button class="btn royal sm" type="button" data-act="checked" data-t="sniffari_programs" data-id="${h(p.id)}">Still right</button><a class="btn ghost sm" href="#/sniffari/${h(p.id)}">Open</a></div></li>`);
  }
  for (const p of fosters.filter(p => p.published && stale(p.checked_on, 90))) {
    todo.push(`<li><b>${h(p.program_name || p.shelter_name)}: details still right?</b><small>${p.checked_on ? `Last checked ${h(nice(p.checked_on))}.` : "Never checked."}</small>
      <div class="btns"><button class="btn royal sm" type="button" data-act="checked" data-t="foster_programs" data-id="${h(p.id)}">Still right</button><a class="btn ghost sm" href="#/fosters/${h(p.id)}">Open</a></div></li>`);
  }
  for (const r of pics.filter(r => r.published && !spotName(r))) {
    todo.push(`<li><b>A photo on ${h(pageTitle(r.page) || r.page)} needs a new spot</b><small>That part of the page was rewritten, so the photo isn't showing. Pick where it should go now.</small>
      <div class="btns"><a class="btn royal sm" href="#/photos/${h(r.id)}">Pick a spot</a></div></li>`);
  }
  for (const r of secs.filter(r => r.published && !slotName(r))) {
    todo.push(`<li><b>“${h(r.heading)}” needs a new place</b><small>The part of ${h(label(SEC_PAGES, r.page) || r.page)} it was under was rewritten, so the section isn't showing. Pick where it should go now.</small>
      <div class="btns"><a class="btn royal sm" href="#/sections/${h(r.id)}">Pick a place</a></div></li>`);
  }
  for (const r of help.filter(r => r.published && !r.cities?.length)) {
    todo.push(`<li><b>${h(r.name)} isn't showing on the site</b><small>It needs a city, so the help pages know which section to list it in.</small>
      <div class="btns"><a class="btn royal sm" href="#/help/${h(r.id)}">Pick its city</a></div></li>`);
  }
  for (const r of help.filter(r => r.published && stale(r.checked_on, 180))) {
    todo.push(`<li><b>${h(r.name)}: still running?</b><small>${r.checked_on ? `Last checked ${h(nice(r.checked_on))}.` : "Never checked."}</small>
      <div class="btns"><button class="btn royal sm" type="button" data-act="checked" data-t="help_resources" data-id="${h(r.id)}">Still running</button><a class="btn ghost sm" href="#/help/${h(r.id)}">Open</a></div></li>`);
  }
  // Links the monthly link check found gone (supabase/migrations/20261216_link_checks.sql). "It opens fine" is for one
  // that works when tapped: some websites turn automatic checks away.
  const LIST_OF = Object.fromEntries(Object.entries(SECTIONS).map(([k, S]) => [S.table, k]));
  for (const b of broken || []) {
    const list = LIST_OF[b.tbl];
    let site = b.url; try { site = new URL(b.url).hostname.replace(/^www\./, ""); } catch {}
    const why = b.status ? "The page it goes to isn't there any more (“page not found”)." : "The website it goes to doesn't exist any more.";
    todo.push(`<li><b>${h(b.label || "A link")}: a link isn't working</b><small>${h(why)} It's a link to ${h(site)}. Found by the monthly link check${b.checked_at ? ` on ${h(niceDay(b.checked_at))}` : ""}.</small>
      <div class="btns">${list ? `<a class="btn royal sm" href="#/${h(list)}/${h(b.row_id)}">Fix the link</a>` : ""}${safeUrl(b.url) ? `<a class="btn ghost sm" href="${h(safeUrl(b.url))}" target="_blank" rel="noopener">Try it</a>` : ""}<button class="btn ghost sm" type="button" data-act="link-ok" data-t="${h(b.tbl)}" data-id="${h(b.row_id)}" data-url="${h(b.url)}">It opens fine</button></div></li>`);
  }
  // what each tile says under its name
  const counts = {
    messages: msgs.length ? `${msgs.length} new` : "None new", reactions: vidWaiting.length ? `${vidWaiting.length} new` : "None new", squawk: plural(posts.length, "post"), scheduled: soon ? `${soon} coming up` : "Plan posts ahead",
    animals: plural(animals.length, "animal"), goals: plural(goals.filter(g => g.status === "active").length, "active goal"), events: plural(events.length, "coming up", "coming up"),
    collabs: plural(collabs.length, "collaboration"), sniffari: plural(progs.length, "program"), fosters: plural(fosters.length, "program"), adventures: plural(advs.length, "day out"),
    videos: plural(videos.length, "video"), places: plural(places.length, "place"), photos: plural(pics.length, "photo"), sections: plural(secs.length, "section"), help: plural(help.length, "listing"),
    visitors: week ? plural(week.days.reduce((a, d) => a + d[1], 0), "view") + " this week" : "",
    fanart: fanWaiting.length ? `${fanWaiting.length} waiting` : plural(fanart.length, "piece"), supporters: plural(supporters.length, "name"),
    pairs: gameWaiting.length ? `${plural(gameWaiting.length, "photo")} sent` : "",
    memorials: memNew ? `${memNew} waiting` : plural(memorials.length, "memorial"), lostwords: lostWords.length ? `${lostWords.length} waiting` : "None waiting",
    lostlinks: `${lostLinks.filter(l => l.published).length} of ${lostLinks.length} showing`,
  };
  badge(msgs.length);
  recheckSub();
  tidyPhotosNow();
  setTimeout(showPushNag); // once the screen is drawn
  render(`<h1>Hi! What needs updating?</h1>
    <div id="pushnag"></div>
    <h2 class="sub">Needs attention</h2>
    ${todo.length ? `<ul class="todo">${todo.join("")}</ul>` : `<p class="allgood">All caught up ✓</p>`}
    ${GROUPS.map(([name, where, keys]) => `<section class="tgroup"><h2 class="sub">${h(name)}</h2><p class="small where">${h(where)}</p>
      <div class="tiles">${keys.map(k => { const [ic, t] = tileOf(k); return `<a class="tile" href="#/${k}"><span class="ic" aria-hidden="true">${ic}</span><b>${h(t)}</b>${counts[k] ? `<small>${h(counts[k])}</small>` : ""}</a>`; }).join("")}</div></section>`).join("")}
    <p class="small foot">Signed in as ${h(session?.email)}. Changes show on the site straight away, unless you pick a time for them to go live.</p>`);
}

// The start screen's tiles, grouped by the part of the site they change: [heading, the pages it covers, tiles].
const GROUPS = [
  ["Post", "The Twin Squawk page", ["squawk", "scheduled"]],
  ["Animals", "Happy Tales, the Story Spotlight and the Willow Woods horses", ["animals"]],
  ["Shelters and rescues", "The Rescues page, Shelter Goals and the Foster page", ["partners", "goals", "events", "collabs", "fosters"]],
  ["Rescues on Sniffari", "The Rescues on Sniffari page", ["montage", "sniffari", "adventures", "videos", "places"]],
  ["Fans and supporters", "The Fan Art and Supporters pages", ["fanart", "supporters"]],
  ["Animal Guardian Alliance games", "The games on the Alliance page", ["situations", "scenarios", "questions", "gameart", "checks", "pairs"]],
  ["Every page", "The words, photos and sections on any page", ["text", "photos", "sections"]],
  ["Help pages", "Help keeping your pet, Caring for Yourself and Wildlife", ["help"]],
  ["A Place for the Lost", "The memorial wall page (only people with its link can find it for now)", ["memorials", "lostwords", "lostlinks"]],
  ["Inbox and settings", "Behind the scenes", ["messages", "reactions", "visitors", "deleted", "settings"]],
];
const SCREENS = { montage: ["🎞️", "Day-out montage"], messages: ["✉️", "Messages"], reactions: ["🎥", "Reaction videos"], lostwords: ["💬", "Memorial comments"], scheduled: ["⏰", "Scheduled"], text: ["✏️", "Wording"], visitors: ["📈", "Visitors"], deleted: ["🗑️", "Recently deleted"], settings: ["⚙️", "Settings"] };
const tileOf = k => SCREENS[k] || [SECTIONS[k].icon, SECTIONS[k].short || SECTIONS[k].title];

// Photos: the pages, each opening on the site with its photo buttons showing (?edit=photos), then the spots still
// waiting for a photo (an empty frame on a card, a photo-wall spot with none yet), each straight to its form.
function photosAbove(rows) {
  const taken = new Set(rows.filter(r => r.published && r.photos?.length).map(r => r.spot));
  const waiting = PAGES.flatMap(([page, title]) => spotsOf(page).filter(x => (x.src === "" || x.look) && !taken.has(x.k)).map(x => ({ ...x, page, title })));
  const at = page => (AREAS.find(a => a.scope === page)?.path || "/").replace(/^\//, "");
  return `<h2 class="sub">Pick a page</h2>
    <div class="pagepick">${PAGES.map(([page, title]) => { const n = rows.filter(r => r.page === page).length;
      return `<a href="${h(CFG.base + at(page))}?edit=photos">${h(title)}${n ? ` <small>${n}</small>` : ""}</a>`; }).join("")}</div>
    <p class="small"><a href="#/photos/new">Or add one here without opening the page</a></p>
    ${waiting.length ? `<h2 class="sub">Waiting for a photo</h2><ul class="todo">${waiting.map(x => `<li><b>${h(x.l)}</b><small>On ${h(x.title)}</small>
      <div class="btns"><a class="btn royal sm" href="#/photos/new?page=${encodeURIComponent(x.page)}&spot=${encodeURIComponent(x.k)}${x.look ? `&layout=${encodeURIComponent(x.look)}` : ""}">＋ ${x.look ? "Add photos" : "Put a photo here"}</a></div></li>`).join("")}</ul>` : ""}`;
}

// Sections: the pages, each opening on the site with "＋ Add a section here" showing (?edit=sections).
function sectionsAbove(rows) {
  const at = page => (AREAS.find(a => a.scope === page)?.path || "/").replace(/^\//, "");
  return `<h2 class="sub">Pick a page</h2>
    <div class="pagepick">${SEC_PAGES.map(([page, title]) => { const n = rows.filter(r => r.page === page).length;
      return `<a href="${h(CFG.base + at(page))}?edit=sections">${h(title)}${n ? ` <small>${n}</small>` : ""}</a>`; }).join("")}</div>
    <p class="small">Or tap “+ Add section” to write one here and pick its place from a list.</p>`;
}

// The day-out montage on Rescues on Sniffari: its own set of photos (one page_photos row at its named spot), picked
// and ordered here. The tile opens it, or starts it when it has none yet.
async function showMontage() {
  const spot = (CFG.spots?.sniffari || []).find(x => x.look === "montage");
  if (!spot) return go("#/photos");
  const rows = await api.list("page_photos", `select=id,published,photos&page=eq.sniffari&spot=eq.${encodeURIComponent(spot.k)}&order=sort.asc,created_at.asc`);
  const row = rows.find(r => r.published) || rows[0];
  go(row ? `#/photos/${encodeURIComponent(row.id)}` : `#/photos/new?page=sniffari&spot=${encodeURIComponent(spot.k)}&layout=montage`);
}

// move: { up, down } for a row that can be moved with arrows (each false at the top or bottom of its group)
function rowHTML(S, key, r, move) {
  const v = S.row(r), pic = photoUrl(v.photo);
  const flags = [r.published && future(r.publish_at) && `⏰ ${niceAt(r.publish_at)}`, ...v.flags].filter(Boolean).map(f => f.startsWith("!") ? `<span class="flag warn">${h(f.slice(1))}</span>` : `<span class="flag">${h(f)}</span>`).join("");
  return `<li data-s="${h((v.title + " " + v.sub).toLowerCase())}" data-tok="${h((S.tokens ? S.tokens(r) : []).join(" "))}"${move ? ' class="movable"' : ""}>
    <a class="row" href="#/${key}/${h(r.id)}"><span class="thumb" aria-hidden="true">${v.emoji || ""}${pic ? `<img src="${h(pic)}" alt="" loading="lazy"${frameData(PP.frame(v.frame))}>` : ""}</span>
    <span class="rt"><b>${h(v.title)}</b><small>${h(v.sub)}</small>${flags ? `<span class="flags">${flags}</span>` : ""}</span><span class="chev" aria-hidden="true">›</span></a>${move ? `<span class="movers">
      <button type="button" class="xbtn" data-move="-1" data-id="${h(r.id)}" aria-label="Move ${h(v.title)} up"${move.up ? "" : " disabled"}>↑</button><button type="button" class="xbtn" data-move="1" data-id="${h(r.id)}" aria-label="Move ${h(v.title)} down"${move.down ? "" : " disabled"}>↓</button></span>` : ""}</li>`;
}

// S.sorts: the list can be put in more than one order, and the choice is kept on this device. One with groups (like
// by status) has a heading over each group. S.reorder: in its first order (as the site shows them), ↑ ↓ arrows move a
// row up or down within its group (S.reorder.group), which numbers the group's Order 10, 20, 30…
async function showList(key) {
  const S = SECTIONS[key];
  let [rows, extra] = await Promise.all([api.list(S.table, S.query), S.load ? S.load() : null]);
  if (S.order) rows = rows.sort(S.order);
  const sorts = S.sorts || (S.reorder ? [["site", "As on the site", (a, b) => (a.sort ?? 100) - (b.sort ?? 100)], ["az", "A–Z", (a, b) => String(S.titleOf(a)).localeCompare(String(S.titleOf(b)), "en", { sensitivity: "base", numeric: true })]] : null);
  const groupKey = r => S.reorder?.group?.(r) ?? "";
  let filter = "all", sort = sorts?.[0][0], shown = rows;
  try { filter = sessionStorage.getItem("f:" + key) || "all"; } catch {}
  try { sort = localStorage.getItem("tt-sort:" + key) || sort; } catch {}
  if (sorts && !sorts.some(x => x[0] === sort)) sort = sorts[0][0];
  const listHTML = () => {
    const [, , order, groupOf] = sorts?.find(x => x[0] === sort) || [];
    const list = shown = order ? [...rows].sort(order) : rows, arrows = S.reorder && sort === sorts[0][0];
    let group = null;
    return list.map(r => {
      const g = groupOf ? groupOf(r) : null, head = g !== null && g !== group ? `<li class="lgroup"><h2 class="sub">${h(g)} <small>${list.filter(x => groupOf(x) === g).length}</small></h2></li>` : "";
      group = g;
      const same = arrows ? list.filter(x => groupKey(x) === groupKey(r)) : [], i = same.indexOf(r);
      return head + rowHTML(S, key, r, arrows && same.length > 1 ? { up: i > 0, down: i < same.length - 1 } : null);
    }).join("");
  };
  render(`<a class="back" href="#/">‹ Start</a>
    <div class="lhead"><h1>${h(S.title)}</h1>${S.above && !S.canAdd ? "" : `<a class="btn royal" href="#/${key}/new">+ Add ${h(S.one)}</a>`}</div>
    ${S.intro ? `<p class="lede">${h(S.intro)}</p>` : ""}
    ${S.above ? S.above(rows, extra) : ""}
    ${S.listHeading ? `<h2 class="sub">${h(S.listHeading)}</h2>` : ""}
    ${S.filters ? `<div class="fchips" role="group" aria-label="Show">${S.filters.map(([v, l]) => `<button type="button" data-filter="${h(v)}" aria-pressed="${v === filter}">${h(l)}</button>`).join("")}</div>` : ""}
    ${rows.length > 4 ? `<label class="sr" for="find">Search</label><input class="search" id="find" type="search" placeholder="Search ${h(S.find || S.title.toLowerCase())}" autocomplete="off">` : ""}
    ${sorts && rows.length > 1 ? `<div class="sortby" role="group" aria-label="Order"><span>Order:</span>${sorts.map(([v, l]) => `<button type="button" data-sort="${h(v)}" aria-pressed="${v === sort}">${h(l)}</button>`).join("")}</div>` : ""}
    ${rows.length ? `<ul class="rows">${listHTML()}</ul>` : `<p class="allgood">${S.above && !S.canAdd ? "Nothing yet." : `Nothing here yet. Tap “Add ${h(S.one)}” to start.`}</p>`}
    <p class="small none" hidden>No matches.</p>`);
  const apply = () => {
    const term = ($("#find")?.value || "").trim().toLowerCase();
    let shown = 0;
    $$(".rows li[data-s]", app).forEach(li => {
      const ok = (!term || li.dataset.s.includes(term)) && (filter === "all" || li.dataset.tok.split(" ").includes(filter));
      li.hidden = !ok; if (ok) shown++;
    });
    // a group's heading shows while something under it does
    $$(".rows .lgroup", app).forEach(g => {
      let any = false;
      for (let n = g.nextElementSibling; n && !n.classList.contains("lgroup"); n = n.nextElementSibling) if (!n.hidden) { any = true; break; }
      g.hidden = !any;
    });
    $(".none", app).hidden = !!shown || !rows.length;
    // the arrows move among neighbours, so they're put away while a search or a filter hides some of them
    $(".rows", app)?.classList.toggle("nomove", !!term || (filter !== "all" && !S.reorder?.byFilter));
  };
  $("#find")?.addEventListener("input", apply);
  $$("[data-filter]", app).forEach(b => b.addEventListener("click", () => {
    filter = b.dataset.filter;
    try { sessionStorage.setItem("f:" + key, filter); } catch {}
    $$("[data-filter]", app).forEach(x => x.setAttribute("aria-pressed", x === b));
    apply();
  }));
  $(".rows", app)?.addEventListener("click", async e => {
    const b = e.target.closest("[data-move]");
    if (!b || b.disabled) return;
    const r = rows.find(x => String(x.id) === b.dataset.id), same = shown.filter(x => groupKey(x) === groupKey(r));
    const i = same.indexOf(r), j = i + Number(b.dataset.move);
    if (j < 0 || j >= same.length) return;
    [same[i], same[j]] = [same[j], same[i]];
    const changes = same.map((x, n) => [x, (n + 1) * 10]).filter(([x, v]) => x.sort !== v);
    $$("[data-move]", app).forEach(x => { x.disabled = true; });
    try {
      await Promise.all(changes.map(([x, v]) => api.save(S.table, x.id, { sort: v }).then(() => { x.sort = v; })));
      toast("Moved ✓");
    } catch (err) { if (err instanceof SignedOut) return route(); toast(err.message, true); }
    $(".rows", app).innerHTML = listHTML();
    apply();
    showFrames(app);
    $(`[data-move="${b.dataset.move}"][data-id="${CSS.escape(b.dataset.id)}"]:not(:disabled)`, app)?.focus();
  });
  $$("[data-sort]", app).forEach(b => b.addEventListener("click", () => {
    sort = b.dataset.sort;
    try { localStorage.setItem("tt-sort:" + key, sort); } catch {}
    $$("[data-sort]", app).forEach(x => x.setAttribute("aria-pressed", x === b));
    $(".rows", app).innerHTML = listHTML();
    apply();
    showFrames(app);
  }));
  apply();
  showFrames(app);
  S.ready?.(extra);
}

/* ---------- fan art sent through the Fan Art page ----------
   It waits in fanart_submissions (the sender's details) and the private fanart-inbox bucket (the art) until it's
   approved or declined here. Approving redraws the art into the site's photos, adds it to the Fan Art page with the
   credit and description given here, then deletes the submission, its file and the sender's email. Declining deletes
   them straight away. */
const fanartWaiting = list => (!list?.length ? "" : `<h2 class="sub">Waiting for you <small>${list.length}</small></h2>
  <ul class="todo fa-wait">${list.map(s => `<li><a class="fa-thumb" href="#/fanart-review/${h(s.id)}" aria-hidden="true" tabindex="-1"><img data-inbox="${h(s.image_path)}" alt=""></a>
    <span><b>${h(s.title || "Untitled")}</b><small>From ${h(s.credit)} · ${h(when(s.created_at))}</small></span>
    <div class="btns"><a class="btn royal sm" href="#/fanart-review/${h(s.id)}">Look at it</a></div></li>`).join("")}</ul>`);
const FAN_INBOX = "fanart-inbox", GAME_INBOX = "game-photo-inbox";
async function inboxArt(path, bucket = FAN_INBOX) {
  let r;
  try { r = await fetch(`${API}/storage/v1/object/authenticated/${bucket}/${encodeURIComponent(path)}`, { headers: { apikey: KEY, Authorization: `Bearer ${await token()}` } }); }
  catch { throw new Error("The art couldn't be loaded. Check your connection and try again."); }
  if (r.status === 401) { keep(null); throw new SignedOut(); }
  if (!r.ok) throw new Error("The art couldn't be loaded. It may have been deleted already.");
  return r.blob();
}
const inboxThumbs = () => $$("img[data-inbox]", app).forEach(img => inboxArt(img.dataset.inbox, img.dataset.bucket || FAN_INBOX).then(b => { img.src = URL.createObjectURL(b); }, () => {}));
async function clearInbox(path, bucket = FAN_INBOX) {
  try { await storage("DELETE", bucket, { prefixes: [path] }); }
  catch (e) { if (e instanceof SignedOut) throw e; throw new Error("The file couldn't be deleted. Please try again."); }
}

/* ---------- photos people send for the games ----------
   Sent through the Send a Photo page and kept privately. There is deliberately no way to approve or publish one from
   here: an editor can look at it, download it, ask the sender a question, or delete it. To use a photo, she draws her
   arrows on it and adds it to a pair like any other photo. */
const gamePhotosWaiting = list => (!list?.length ? "" : `<h2 class="sub">Photos people sent <small>${list.length}</small></h2>
  <p class="small">From the Send a Photo page. None of these are on the site.</p>
  <ul class="todo fa-wait">${list.map(s => `<li><a class="fa-thumb" href="#/gamephoto/${h(s.id)}" aria-hidden="true" tabindex="-1"><img data-inbox="${h(s.image_path)}" data-bucket="${GAME_INBOX}" alt=""></a>
    <span><b>${h(s.pair_title || "Something else")}</b><small>${s.credit ? `From ${h(s.credit)} · ` : ""}${h(when(s.created_at))}</small></span>
    <div class="btns"><a class="btn royal sm" href="#/gamephoto/${h(s.id)}">Look at it</a></div></li>`).join("")}</ul>`);
async function showGamePhoto(id) {
  const [s] = await api.list("game_photo_submissions", `select=*&id=eq.${encodeURIComponent(id || "")}`);
  if (!s) {
    render(`<a class="back" href="#/pairs">‹ Matching</a><h1>Not found</h1><p class="note">That one wasn't found. It may have been deleted already.</p>`);
    return;
  }
  const url = URL.createObjectURL(await inboxArt(s.image_path, GAME_INBOX)), mail = encodeURIComponent(s.email).replace(/%40/g, "@");
  const file = `game-photo-${slugify(s.pair_title || "other")}-${s.created_at.slice(0, 10)}.jpg`;
  render(`<a class="back" href="#/pairs">‹ Matching</a>
    <h1>${h(s.pair_title ? `For ${s.pair_title}` : "A photo for the games")}</h1>
    <p class="small">${s.credit ? `From ${h(s.credit)}, sent` : "Sent"} ${h(when(s.created_at))}</p>
    <figure class="fa-big"><img src="${h(url)}" alt="The photo they sent"></figure>
    <dl class="mdet">
      <dt>What they say it shows</dt><dd>${h(s.pair_title || "Something not on the list")}</dd>
      <dt>Credit them as</dt><dd>${s.credit ? h(s.credit) : "They didn't give a name, so no credit."}</dd>
      ${s.note ? `<dt>Their note</dt><dd class="mbody">${h(s.note)}</dd>` : ""}
      <dt>Email</dt><dd>${h(s.email)}</dd>
    </dl>
    <p class="small">When they sent it, they said they took the photo and it's their pet (or the owner said it's OK), that it's OK to use it in the games with arrows drawn on it, credited with the name they gave, and that they're 13 or older or a parent or guardian.</p>
    <p class="note">This photo isn't on the site, and nothing on this screen can put it there. To use it, download it, draw your arrows on it, and add it to the pair under Matching, like any other photo${s.credit ? `. Type “${h(s.credit)}” into the pair's Photo by box so they're credited` : ""}. Check first that nothing in it shows a person or where someone lives.</p>
    <div class="btns"><a class="btn royal" href="${h(url)}" download="${h(file)}">Download the photo</a>
      ${s.pair_id ? `<a class="btn ghost" href="#/pairs/${h(s.pair_id)}">Open the pair</a>` : ""}
      <a class="btn ghost" href="mailto:${h(mail)}?subject=${encodeURIComponent("Your photo for the Animal Guardian Alliance games")}">Ask them a question</a></div>
    <div class="danger"><button class="linkbtn" type="button" data-act="gp-delete">Delete this photo</button></div>`);
  $('[data-act="gp-delete"]', app).addEventListener("click", async () => {
    if (!confirm("Delete this photo?\n\nIt's deleted for good, along with the sender's email. A copy you've downloaded stays with you.")) return;
    try {
      await clearInbox(s.image_path, GAME_INBOX);
      await api.drop("game_photo_submissions", s.id);
      toast("Deleted");
      go("#/pairs");
    } catch (err) { if (err instanceof SignedOut) return route(); toast(err.message, true); }
  });
}
async function showFanartReview(id) {
  const [s] = await api.list("fanart_submissions", `select=*&id=eq.${encodeURIComponent(id || "")}`);
  if (!s) {
    render(`<a class="back" href="#/fanart">‹ Fan art</a><h1>Not found</h1><p class="note">That one wasn't found. It may have been approved or declined already.</p>`);
    return;
  }
  const art = await inboxArt(s.image_path);
  const fields = SECTIONS.fanart.fields.filter(f => ["photo_alt", "credit", "credit_url", "title"].includes(f.name));
  const link = safeUrl(s.credit_url), mail = encodeURIComponent(s.email).replace(/%40/g, "@");
  render(`<a class="back" href="#/fanart">‹ Fan art</a>
    <h1>${h(s.title || "Fan art")}</h1>
    <p class="small">From ${h(s.credit)}, sent ${h(when(s.created_at))}</p>
    <figure class="fa-big"><img src="${h(URL.createObjectURL(art))}" alt="The art they sent"></figure>
    <dl class="mdet">
      ${s.note ? `<dt>Their note</dt><dd class="mbody">${h(s.note)}</dd>` : ""}
      ${link ? `<dt>Their art page</dt><dd><a href="${h(link)}" target="_blank" rel="noopener nofollow">${h(link.replace(/^https:\/\//, ""))}</a></dd>` : ""}
      <dt>Email</dt><dd>${h(s.email)}</dd>
    </dl>
    <p class="small">When they sent it, they said they made it (or their child did), that it's OK to show it on this site and in your videos and posts with this credit, and that they're 13 or older or a parent or guardian.</p>
    <div class="btns"><a class="btn ghost sm" href="mailto:${h(mail)}?subject=${encodeURIComponent("Your fan art for TheTerr0rTw!ns")}">Ask them a question</a></div>
    <form class="form eform" id="fa-review" novalidate>
      <h2 class="sub">Approve it</h2>
      <p class="small">It goes on the Fan Art page straight away, with the credit below. Check it's the way they asked, and that nothing in it shows a person or where someone lives.</p>
      ${fields.map(f => fieldHTML(f, s[f.name], { vals: s })).join("")}
      <div class="btns"><button class="btn royal" type="submit">Approve and show it</button><button class="btn ghost" type="button" data-act="decline">Decline</button></div>
      <p class="formmsg" role="status" aria-live="polite"></p>
    </form>`);
  const form = $("#fa-review", app), out = $(".formmsg", form), btns = $$("button", form);
  const busy = (on, text = "") => { btns.forEach(b => { b.disabled = on; }); out.textContent = text; };
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const v = readForm(form, fields), bad = validate(form, fields, v);
    if (bad) { out.textContent = "Please fix the highlighted fields."; $("input,textarea", bad)?.focus(); return; }
    busy(true, "Approving…");
    let added = false;
    try {
      const { url, w, h: tall } = await upload(art, "fanart", v.credit); // redrawn again here, so only the picture goes public
      await api.add("fanart", { ...v, photo_url: url, w, h: tall, published: true });
      added = true;
      await clearInbox(s.image_path);
      await api.drop("fanart_submissions", s.id);
      toast("Approved ✓ It's on the Fan Art page.");
      go("#/fanart");
    } catch (err) {
      if (err instanceof SignedOut) return route();
      busy(false, added ? `It's on the Fan Art page, but the copy they sent wasn't cleared out: ${err.message} Tap Decline to finish clearing it.` : err.message);
      if (added) $("[type=submit]", form).disabled = true;
    }
  });
  $('[data-act="decline"]', form).addEventListener("click", async () => {
    if (!confirm("Decline this art?\n\nIt's deleted for good, along with the sender's email. (If you've just approved it, it stays on the Fan Art page.)")) return;
    busy(true, "Deleting…");
    try {
      await clearInbox(s.image_path);
      await api.drop("fanart_submissions", s.id);
      toast("Declined, and deleted");
      go("#/fanart");
    } catch (err) {
      if (err instanceof SignedOut) return route();
      busy(false, err.message);
    }
  });
}

/* ---------- A Place for the Lost: memorials and comments visitors send ----------
   A memorial waits in memorial_submissions (the pet's name, their story and any email) and the private memorial-inbox
   bucket (the photo) until it's approved, held or rejected here. Approving redraws the photo into the site's photos,
   adds it to the wall with the name, story and description given here, then deletes the submission, its photo and
   any email. Hold keeps it here, off the start screen's list. Rejecting deletes it straight away and sends nothing.
   Comments wait in memorial_comments, unseen, until they're approved the same way. */
const MEM_INBOX = "memorial-inbox";
const memorialsWaiting = list => {
  if (!list?.length) return "";
  const item = s => `<li><a class="fa-thumb" href="#/memorial-review/${h(s.id)}" aria-hidden="true" tabindex="-1"><img data-inbox="${h(s.image_path)}" data-bucket="${MEM_INBOX}" alt=""></a>
    <span><b>${h(s.name)}</b><small>${s.held ? "On hold · " : ""}Sent ${h(when(s.created_at))}</small></span>
    <div class="btns"><a class="btn royal sm" href="#/memorial-review/${h(s.id)}">Look at it</a></div></li>`;
  const fresh = list.filter(s => !s.held), held = list.filter(s => s.held);
  return `${fresh.length ? `<h2 class="sub">Waiting for you <small>${fresh.length}</small></h2>
    <p class="small">Sent through the page's form. None of these are on the page until you approve them.</p>
    <ul class="todo fa-wait">${fresh.map(item).join("")}</ul>` : ""}
    ${held.length ? `<h2 class="sub">On hold <small>${held.length}</small></h2><ul class="todo fa-wait">${held.map(item).join("")}</ul>` : ""}
    <p class="small"><a href="#/lostwords">Comments people left for the animals ›</a></p>`;
};
async function showMemorialReview(id) {
  const [s] = await api.list("memorial_submissions", `select=*&id=eq.${encodeURIComponent(id || "")}`);
  if (!s) {
    render(`<a class="back" href="#/memorials">‹ A Place for the Lost</a><h1>Not found</h1><p class="note">That one wasn't found. It may have been approved or rejected already.</p>`);
    return;
  }
  const art = await inboxArt(s.image_path, MEM_INBOX), mail = s.email ? encodeURIComponent(s.email).replace(/%40/g, "@") : "";
  const fields = SECTIONS.memorials.fields.filter(f => ["photo_alt", "name", "story"].includes(f.name)).map(f => (f.name === "story" ? { ...f, required: true, help: "Leave a blank line between paragraphs. The card shows the start of it, and “Read more” shows the rest." } : f));
  render(`<a class="back" href="#/memorials">‹ A Place for the Lost</a>
    <h1>${h(s.name)}</h1>
    <p class="small">Sent ${h(when(s.created_at))}${s.held ? " · On hold" : ""}</p>
    <figure class="fa-big"><img src="${h(URL.createObjectURL(art))}" alt="The photo they sent"></figure>
    <dl class="mdet"><dt>Email</dt><dd>${s.email ? h(s.email) : "None. They chose to stay anonymous."}</dd></dl>
    <p class="small">When they sent it, they said it was their pet (or the family said it's OK), that it's OK to show the photo, name and story on this page, and that they're 13 or older or a parent or guardian.</p>
    ${s.email ? `<div class="btns"><a class="btn ghost sm" href="mailto:${h(mail)}?subject=${encodeURIComponent("Your memorial on A Place for the Lost")}">Ask them a question</a></div>` : ""}
    <form class="form eform" id="mem-review" novalidate>
      <h2 class="sub">Approve it</h2>
      <p class="small">It goes on the wall straight away, as it reads below. You can tidy it first: take out a last name, an address or anything that shows where someone lives. Their email is never shown.</p>
      ${fields.map(f => fieldHTML(f, s[f.name], { vals: s })).join("")}
      <div class="btns"><button class="btn royal" type="submit">Approve and put it on the wall</button>
        <button class="btn ghost" type="button" data-mem="hold">${s.held ? "Take it off hold" : "Hold for now"}</button>
        <button class="btn ghost" type="button" data-mem="reject">Reject</button></div>
      <p class="small">Hold keeps it here, off the start screen's list, until you decide. Rejecting deletes it, and nothing is ever sent to them.</p>
      <p class="formmsg" role="status" aria-live="polite"></p>
    </form>`);
  const form = $("#mem-review", app), out = $(".formmsg", form), btns = $$("button", form);
  const busy = (on, text = "") => { btns.forEach(b => { b.disabled = on; }); out.textContent = text; };
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const v = readForm(form, fields), bad = validate(form, fields, v);
    if (bad) { out.textContent = "Please fix the highlighted fields."; $("input,textarea", bad)?.focus(); return; }
    busy(true, "Approving…");
    let added = false;
    try {
      const { url, w, h: tall } = await upload(art, "memorials", v.name); // redrawn again here, so only the picture goes public
      await api.add("memorials", { ...v, photo_url: url, w, h: tall, ours: false, published: true });
      added = true;
      await clearInbox(s.image_path, MEM_INBOX);
      await api.drop("memorial_submissions", s.id);
      toast("Approved ✓ It's on the wall.");
      go("#/memorials");
    } catch (err) {
      if (err instanceof SignedOut) return route();
      busy(false, added ? `It's on the wall, but the copy they sent wasn't cleared out: ${err.message} Tap Reject to finish clearing it (it stays on the wall).` : err.message);
      if (added) $("[type=submit]", form).disabled = true;
    }
  });
  $('[data-mem="hold"]', form).addEventListener("click", async () => {
    busy(true, "Saving…");
    try {
      await api.save("memorial_submissions", s.id, { held: !s.held });
      toast(s.held ? "Taken off hold" : "On hold. It stays here until you decide.");
      go("#/memorials");
    } catch (err) { if (err instanceof SignedOut) return route(); busy(false, err.message); }
  });
  $('[data-mem="reject"]', form).addEventListener("click", async () => {
    if (!confirm("Reject this memorial?\n\nIt's deleted for good, with any email they gave. Nothing is sent to them. (If you've just approved it, it stays on the wall.)")) return;
    busy(true, "Deleting…");
    try {
      await clearInbox(s.image_path, MEM_INBOX);
      await api.drop("memorial_submissions", s.id);
      toast("Rejected. Nothing was sent to them.");
      go("#/memorials");
    } catch (err) { if (err instanceof SignedOut) return route(); busy(false, err.message); }
  });
}
// Comments left for the animals on the wall: new ones, ones on hold, and ones showing on the page.
async function showLostWords(view) {
  const [rows, mems] = await Promise.all([
    api.list("memorial_comments", "select=*&order=created_at.desc&limit=500"),
    api.list("memorials", "select=id,name"),
  ]);
  const nameOf = id => mems.find(m => m.id === id)?.name || "An animal no longer on the page";
  const isNew = c => !c.approved && !c.held, isHeld = c => !c.approved && c.held;
  const list = rows.filter(view === "held" ? isHeld : view === "shown" ? c => c.approved : isNew);
  const tabs = [["new", `New (${rows.filter(isNew).length})`], ["held", "On hold"], ["shown", "On the page"]];
  render(`<a class="back" href="#/memorials">‹ A Place for the Lost</a><h1>Memorial comments</h1>
    <p class="lede">Comments people left for the animals on A Place for the Lost. Nothing shows on the page until you approve it, and rejecting one sends nothing to anyone.</p>
    <div class="fchips" role="group" aria-label="Show">${tabs.map(([v, l]) => `<a href="#/lostwords/${v}" aria-current="${v === view}">${h(l)}</a>`).join("")}</div>
    ${list.length ? `<ul class="msgs">${list.map(c => `<li class="msg${c.approved ? " done" : ""}">
        <div class="mtop"><span class="chip c-topic">Comment</span><time datetime="${h(c.created_at)}">${h(when(c.created_at))}</time></div>
        <h2>For ${h(nameOf(c.memorial_id))}</h2>
        <p class="memail">From ${h(c.name || "someone who didn't give a name")}</p>
        <p class="mbody">${h(c.body)}</p>
        ${c.approved && c.approved_at ? `<p class="small">On the page since ${h(niceDay(c.approved_at))}.</p>` : ""}
        <div class="btns">${c.approved ? `<button class="linkbtn" type="button" data-act="lw-remove" data-id="${h(c.id)}">Take it off the page</button>`
          : `<button class="btn royal sm" type="button" data-act="lw-ok" data-id="${h(c.id)}">Approve</button>
          <button class="btn ghost sm" type="button" data-act="${c.held ? "lw-unhold" : "lw-hold"}" data-id="${h(c.id)}">${c.held ? "Take off hold" : "Hold"}</button>
          <button class="linkbtn" type="button" data-act="lw-reject" data-id="${h(c.id)}">Reject</button>`}</div></li>`).join("")}</ul>`
      : `<p class="allgood">${view === "new" ? "No new comments ✓" : "Nothing here."}</p>`}`);
}

/* ---------- forms ---------- */
const fid = n => "f-" + n;
const barRow = b => `<div class="bar-row" data-id="${h(b.id || "")}">
  <label>What<input name="bar_label" value="${h(b.label || "")}" maxlength="80" placeholder="Round bales" autocomplete="off"></label>
  <label>Goal<input name="bar_target" type="number" inputmode="decimal" min="1" step="any" value="${h(b.target ?? "")}"></label>
  <label>So far<input name="bar_current" type="number" inputmode="decimal" min="0" step="any" value="${h(b.current ?? "")}" placeholder="–"></label>
  <button type="button" class="xbtn" data-bar-remove aria-label="Remove this line">✕</button></div>`;

// Keys in the order the database keeps them (jsonb sorts keys), so an unchanged journey compares equal.
const stepRow = s => `<div class="step-row">
  <label>What happened<input name="j_label" value="${h(s.label || "")}" maxlength="80" placeholder="Went to a foster home" autocomplete="off"></label>
  <label>When<input name="j_date" type="date" value="${h(s.date || "")}"></label>
  <label class="wide">Details<textarea name="j_detail" rows="2" maxlength="500" placeholder="Learning to love car rides">${h(s.detail || "")}</textarea></label>
  <div class="step-btns"><button type="button" class="xbtn" data-step-up aria-label="Move this step up">↑</button><button type="button" class="xbtn" data-step-down aria-label="Move this step down">↓</button><button type="button" class="xbtn" data-step-remove aria-label="Remove this step">✕</button></div></div>`;

// Newest first, like the site shows them. Keys in the database's order (date, text), as with the journey.
const noteRow = n => `<div class="step-row note-row">
  <label>Date<input name="u_date" type="date" value="${h(n.date || "")}"></label>
  <label class="wide">Update or note<textarea name="u_text" rows="3" maxlength="1000" placeholder="Went on a day out to the beach and loved the waves">${h(n.text || "")}</textarea></label>
  <div class="step-btns"><button type="button" class="xbtn" data-note-remove aria-label="Remove this update">✕</button></div></div>`;

// A short list of small records, like extra links: f.cols = [{ key, label, url?, max?, ph?, need? }].
// Keys go in the order the database keeps them (jsonb sorts keys by length), so an unchanged list compares equal.
const jsonbOrder = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)));
const rowsRow = (f, r) => `<div class="step-row rows-row">
  ${f.cols.map(c => `<label>${h(c.label)}<input name="r_${f.name}_${c.key}"${c.url ? ' type="url" inputmode="url" placeholder="https://"' : ` type="text"${c.ph ? ` placeholder="${h(c.ph)}"` : ""}`} maxlength="${c.max || 300}" value="${h(r[c.key] || "")}" autocomplete="off"></label>`).join("")}
  <div class="step-btns"><button type="button" class="xbtn" data-row-up aria-label="Move up">↑</button><button type="button" class="xbtn" data-row-down aria-label="Move down">↓</button><button type="button" class="xbtn" data-row-remove aria-label="Remove">✕</button></div></div>`;

// one photo in a gallery: the first one is the cover. fr: its framing ({x, y, z}), kept in data-frame.
const frameData = fr => (fr ? ` data-frame="${h(JSON.stringify(fr))}"` : "");
const galBtns = framed => `<span class="gal-btns"><button type="button" class="xbtn" data-gal-left aria-label="Move this photo earlier">‹</button><button type="button" class="xbtn" data-gal-right aria-label="Move this photo later">›</button><button type="button" class="xbtn" data-gal-remove aria-label="Remove this photo">✕</button></span>`
  + (framed ? `<button type="button" class="xbtn gal-frame" data-gal-frame aria-label="Move or zoom this photo in its frame">⤢</button>` : "");
const galItem = (u, fr, framed) => `<li class="gal-item" data-url="${h(u)}"${frameData(fr)}><img src="${h(photoUrl(u))}" alt=""${frameData(fr)}>
  ${galBtns(framed)}</li>`;

// a photo with its description, in a gallery that has them (photos on the pages): { url, alt, w, h, x, y, z }
const altItem = p => { const fr = PP.frame(p); return `<li class="gal-item with-alt" data-url="${h(p.url)}"${p.w > 0 && p.h > 0 ? ` data-w="${h(p.w)}" data-h="${h(p.h)}"` : ""}${frameData(fr)}>
  <span class="gal-pic"><img src="${h(photoUrl(p.url))}" alt=""${frameData(fr)}>
  ${galBtns(true)}</span>
  <label class="gal-alt">What's in it<input name="g_alt" maxlength="300" value="${h(p.alt || "")}" placeholder="A dog asleep in the grass" autocomplete="off"></label></li>`; };

// a dropdown's choices: [value, label] pairs or { k, l, g } (g: the group it's shown under). A saved value
// that's no longer a choice stays, marked, so nothing is lost before it's changed.
function selectOpts(f, opts, v) {
  let out = `<option value="">${h(f.placeholder || "Pick one…")}</option>`, group = null;
  for (const o of opts) {
    const [val, l, g = null] = Array.isArray(o) ? o : [o.k, o.l, o.g];
    if (g !== group) { if (group) out += "</optgroup>"; if (g) out += `<optgroup label="${h(g)}">`; group = g; }
    out += `<option value="${h(val)}"${val === v ? " selected" : ""}>${h(l)}</option>`;
  }
  if (group) out += "</optgroup>";
  if (v && !opts.some(o => (Array.isArray(o) ? o[0] : o.k) === v)) out += `<option value="${h(v)}" selected>${h(f.missing || v)}</option>`;
  return out;
}

function fieldHTML(f, v, ctx) {
  const id = fid(f.name), help = f.help ? `<p class="hint" id="${id}-h">${h(f.help)}</p>` : "";
  const desc = f.help ? ` aria-describedby="${id}-h"` : "", req = f.required ? " required" : "", max = f.max ? ` maxlength="${f.max}"` : "";
  const lab = `<label for="${id}">${h(f.label)}</label>`;
  const wrap = inner => `<div class="field" data-f="${f.name}">${inner}${help}<p class="err" hidden></p></div>`;
  switch (f.type) {
    case "text": case "url": case "number":
      return wrap(lab + `<input id="${id}" name="${f.name}" type="${f.type === "url" ? "url" : f.type === "number" ? "number" : "text"}"${f.type === "url" ? ' inputmode="url" placeholder="https://"' : ""}${f.type === "number" ? ` inputmode="numeric" step="1"${f.min != null ? ` min="${f.min}"` : ""}${f.most != null ? ` max="${f.most}"` : ""}` : ""}${f.inputmode ? ` inputmode="${f.inputmode}"` : ""}${f.list ? ` list="${f.list}"` : f.suggest ? ` list="${id}-l"` : ""} value="${h(v ?? "")}"${req}${max}${desc} autocomplete="off">`
        + (f.suggest ? `<datalist id="${id}-l">${f.suggest.map(x => `<option value="${h(x)}">`).join("")}</datalist>` : ""));
    case "textarea":
      return wrap(lab + `<textarea id="${id}" name="${f.name}" rows="${f.rows || 3}"${req}${max}${desc}>${h(v ?? "")}</textarea>`);
    case "lines":
      return wrap(lab + `<textarea id="${id}" name="${f.name}" rows="${f.rows || 3}"${desc}>${h((v || []).join("\n"))}</textarea>`);
    case "date":
      return wrap(lab + `<div class="inrow"><input id="${id}" name="${f.name}" type="date" value="${h(v ?? "")}"${req}${desc}>${f.today ? `<button type="button" class="btn ghost sm" data-today="${f.name}">${h(f.today)}</button>` : ""}</div>`);
    case "partner":
      return wrap(lab + `<select id="${id}" name="${f.name}"${req}${desc}>${f.required ? (v ? "" : '<option value="">Pick one…</option>') : '<option value="">None</option>'}${ctx.partners.map(p => `<option value="${h(p.id)}"${p.id === v ? " selected" : ""}>${h(p.name)}${p.published && p.feature_ok ? "" : " (hidden)"}</option>`).join("")}</select>`);
    case "select":
      return wrap(lab + `<select id="${id}" name="${f.name}"${req}${desc}>${selectOpts(f, typeof f.options === "function" ? f.options(ctx.vals || {}) : f.options, v)}</select>`);
    case "choice": // f.pictures: a small drawing of each choice, for how a photo looks on the page
      return wrap(`<fieldset class="choice${f.pictures ? " pics" : ""}"${desc}><legend>${h(f.label)}</legend><div class="opts">${f.options.map(([val, l]) => `<label class="opt"><input type="radio" name="${f.name}" value="${h(val)}"${val === v ? " checked" : ""}><span>${f.pictures ? `<i class="look look-${h(val)}" aria-hidden="true"></i>` : ""}${h(l)}</span></label>`).join("")}</div></fieldset>`);
    case "tags":
      return wrap(`<fieldset class="checks-f"${desc}><legend>${h(f.label)}</legend><div class="checks">${f.options.map(([val, l]) => `<label><input type="checkbox" name="${f.name}" value="${h(val)}"${(v || []).includes(val) ? " checked" : ""}> ${h(l)}</label>`).join("")}</div></fieldset>`);
    case "toggle":
      return `<div class="field" data-f="${f.name}"><label class="switch"><input type="checkbox" name="${f.name}" role="switch"${v ? " checked" : ""}><span class="track" aria-hidden="true"></span><span class="lbl">${h(f.label)}${f.help ? `<small>${h(f.help)}</small>` : ""}</span></label></div>`;
    case "photo": { // f.frame: the column its framing goes in; shown in the shape it has on the site
      const pic = photoUrl(v), fr = f.frame ? PP.frame(ctx.vals?.[f.frame]) : null;
      return wrap(`<span class="flabel">${h(f.label)}</span><div class="photo-field">
        <div class="pf-pic"${f.shapes ? ` data-shape="${h(f.shapes[0].a)}"` : ""}>${pic ? `<img src="${h(pic)}" alt="Current photo"${frameData(fr)}>` : `<span>No photo yet</span>`}</div>
        <div class="pf-side"><label class="btn ghost sm pick">${pic ? "Change photo" : "Choose a photo"}<input type="file" accept="image/*" class="sr" data-photo="${f.name}"></label>
        ${f.frame ? `<button type="button" class="btn ghost sm" data-frame-btn="${f.name}"${pic ? "" : " hidden"}>⤢ Move or zoom</button>` : ""}
        <button type="button" class="btn ghost sm" data-photo-remove="${f.name}"${pic ? "" : " hidden"}>Remove photo</button>
        <p class="hint">Photos are shrunk, and hidden data like location is removed, before they upload.</p></div>
        <input type="hidden" name="${f.name}" value="${h(v ?? "")}">${f.frame ? `<input type="hidden" name="${f.frame}" value="${h(fr ? JSON.stringify(fr) : "")}">` : ""}</div>`);
    }
    case "journey":
      return wrap(`<span class="flabel">${h(f.label)}</span><div class="steps-ed">${(v || []).map(stepRow).join("")}</div>
        <div class="btns"><button type="button" class="btn ghost sm" data-step-add>+ Add a step</button><button type="button" class="btn ghost sm" data-step-fill>Fill in from the dates</button></div>`);
    case "updates":
      return wrap(`<span class="flabel">${h(f.label)}</span><div class="notes-ed">${(v || []).map(noteRow).join("")}</div>
        <button type="button" class="btn ghost sm" data-note-add>+ Add an update</button>`);
    case "gallery": { // f.frames: the column its photos' framings go in, by address
      const frs = f.frames ? ctx.vals?.[f.frames] || {} : {};
      return wrap(`<span class="flabel">${h(f.label)}</span><ul class="gal-ed${f.alt ? " alts" : ""}" data-gallery="${f.name}">${(v || []).map(x => (f.alt ? altItem(x) : galItem(x, PP.frame(frs[x]), !!f.frames))).join("")}</ul>
        ${f.current ? `<button type="button" class="btn ghost sm" data-use-current="${f.name}" hidden>⤢ Move or zoom the photo that's there now</button>` : ""}
        <label class="btn ghost sm pick">+ Add photos<input type="file" accept="image/*" multiple class="sr" data-gallery-add="${f.name}"></label>
        <p class="hint gal-status" aria-live="polite"></p>`);
    }
    case "rows":
      return wrap(`<span class="flabel">${h(f.label)}</span><div class="rows-ed" data-rows-of="${f.name}">${(v || []).map(r => rowsRow(f, r)).join("")}</div>
        <button type="button" class="btn ghost sm" data-row-add="${f.name}">${h(f.add || "+ Add one")}</button>`);
    case "golive": { // f.name: the time it goes live; the box keeps the saved time, so one that's already passed stays as it was
      const at = future(v), went = v && !at ? `<p class="hint">It went live on its own ${h(niceAt(v))}.</p>` : "";
      return wrap(`<fieldset class="choice"${desc}><legend>${h(f.label)}</legend><div class="opts">
        <label class="opt"><input type="radio" name="${f.name}_how" value="now"${at ? "" : " checked"}><span>Right away</span></label>
        <label class="opt"><input type="radio" name="${f.name}_how" value="at"${at ? " checked" : ""}><span>At a set time</span></label></div></fieldset>
        <div class="inrow" data-at${at ? "" : " hidden"}><input id="${id}" name="${f.name}" type="datetime-local" value="${h(at ? localInput(v) : "")}" min="${h(localInput(Date.now()))}" data-orig="${h(v || "")}" aria-label="The day and time it goes live"></div>${went}`);
    }
    case "bars":
      return wrap(`<span class="flabel">${h(f.label)}</span><div class="bars">${[...(v || [])].sort((a, b) => a.sort - b.sort).map(barRow).join("")}</div><button type="button" class="btn ghost sm" data-bar-add>+ Add a line</button>`);
  }
  return "";
}

const num = s => (s === "" || s === null || s === undefined ? null : Number(s));
// an email address typed into a link box turns into "https://name@gmail.com", which only opens gmail.com
const emailish = u => { try { return !!new URL(u).username; } catch { return false; } };
function cleanUrl(s) {
  s = String(s || "").trim();
  // a share sheet often pastes the page's title in front of the link: keep just the link
  if (/\s/.test(s) && /https?:\/\/\S/i.test(s)) s = s.match(/https?:\/\/\S+/i)[0];
  if (s && !/^[a-z][a-z0-9+.-]*:/i.test(s) && /\.[a-z]{2,}/i.test(s)) s = "https://" + s; // "vbspca.com" is fine too
  return s;
}
function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    const el = form.elements[f.name];
    switch (f.type) {
      case "toggle": out[f.name] = !!el?.checked; break;
      case "choice": { const x = $(`input[name="${f.name}"]:checked`, form)?.value ?? null; out[f.name] = f.num && x !== null ? Number(x) : x; break; } // f.num: stored as a number
      case "tags": out[f.name] = $$(`input[name="${f.name}"]:checked`, form).map(i => i.value); break;
      case "lines": out[f.name] = el.value.split("\n").map(s => s.trim()).filter(Boolean); break;
      case "number": {
        let n = el.value === "" ? (f.dflt ?? null) : Math.round(Number(el.value));
        if (n !== null && f.min != null) n = Math.max(f.min, n);
        if (n !== null && f.most != null) n = Math.min(f.most, n);
        out[f.name] = n; break;
      }
      case "url": out[f.name] = cleanUrl(el.value) || null; break;
      case "gallery": { // with descriptions: { url, alt, w, h, x, y, z } in the database's key order, so an unchanged one compares equal
        const items = $$(`[data-gallery="${f.name}"] .gal-item`, form), frameOf = li => (li.dataset.frame ? JSON.parse(li.dataset.frame) : null);
        out[f.name] = items.map(li => !f.alt ? li.dataset.url
          : jsonbOrder({ url: li.dataset.url, alt: $("[name=g_alt]", li).value.trim(), ...(li.dataset.w ? { w: Number(li.dataset.w), h: Number(li.dataset.h) } : {}), ...(frameOf(li) || {}) }));
        if (f.frames) out[f.frames] = jsonbOrder(Object.fromEntries(items.filter(frameOf).map(li => [li.dataset.url, frameOf(li)])));
        break;
      }
      case "rows": // empty rows are dropped
        out[f.name] = $$(`[data-rows-of="${f.name}"] .rows-row`, form)
          .map(r => jsonbOrder(Object.fromEntries(f.cols.map(c => { const x = $(`[name="r_${f.name}_${c.key}"]`, r).value; return [c.key, c.url ? cleanUrl(x) : x.trim()]; }))))
          .filter(o => Object.values(o).some(Boolean));
        break;
      case "journey": // empty rows are dropped
        out[f.name] = $$(".steps-ed .step-row", form).map(r => ({ date: $("[name=j_date]", r).value || null, label: $("[name=j_label]", r).value.trim(), detail: $("[name=j_detail]", r).value.trim() || null }))
          .filter(s => s.label || s.detail || s.date);
        break;
      case "updates": // empty rows are dropped; newest first, undated last, as on the site
        out[f.name] = $$(".note-row", form).map(r => ({ date: $("[name=u_date]", r).value || null, text: $("[name=u_text]", r).value.trim() }))
          .filter(n => n.text || n.date).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        break;
      case "golive": { // a time that's already passed (it's live) stays as it was, so saving changes nothing
        const orig = el.dataset.orig || null, at = $(`input[name="${f.name}_how"]:checked`, form)?.value === "at";
        out[f.name] = !at ? (orig && !future(orig) ? orig : null) : !el.value || isNaN(new Date(el.value)) ? null : orig && localInput(orig) === el.value ? orig : new Date(el.value).toISOString();
        break;
      }
      case "bars":
        out[f.name] = $$(".bar-row", form).map((r, i) => ({ id: r.dataset.id || null, label: $("[name=bar_label]", r).value.trim(), target: num($("[name=bar_target]", r).value), current: num($("[name=bar_current]", r).value), sort: i + 1 }));
        break;
      default: out[f.name] = (el?.value ?? "").trim() || null;
    }
    if (f.frame) { const fe = form.elements[f.frame]; out[f.frame] = fe?.value ? JSON.parse(fe.value) : null; }
  }
  return out;
}
function validate(form, fields, vals) {
  let first = null;
  for (const f of fields) {
    const box = $(`[data-f="${f.name}"]`, form), err = box && $(".err", box);
    if (!err) continue;
    const v = vals[f.name];
    let msg = "";
    if (!box.hidden) {
      if (f.required && (v === null || v === "")) msg = "Please fill this in.";
      else if (f.type === "url" && v && emailish(v)) msg = "That's an email address, not a web link. Put it in the Email box.";
      else if (f.type === "url" && v && !safeUrl(v)) msg = "That doesn't look like a web link. It should start with https://";
      else if (f.check && v && !f.check[0].test(v)) msg = f.check[1];
      else if (f.after && v && vals[f.after] && v < vals[f.after]) msg = "This can't be before the start date.";
      else if (f.type === "gallery" && f.alt && v.some(p => !p.alt)) {
        $$(".gal-item", box).forEach(li => li.classList.toggle("bad", !$("[name=g_alt]", li).value.trim()));
        msg = "Each photo needs a short description, for people who can't see it.";
      }
      else if (f.validate && (msg = f.validate(v, vals) || "")) { /* its own check */ }
      else if (f.type === "golive" && $(`input[name="${f.name}_how"]:checked`, form)?.value === "at") {
        if (!v) msg = "Pick the day and time it should go live.";
        else if (v !== (form.elements[f.name].dataset.orig || null) && !future(v)) msg = "That time has already passed. Pick a time coming up, or choose “Right away”.";
      }
      else if (f.type === "journey") {
        $$(".step-row", box).forEach(r => r.classList.toggle("bad", !$("[name=j_label]", r).value.trim() && !!($("[name=j_detail]", r).value.trim() || $("[name=j_date]", r).value)));
        if (v.some(s => !s.label)) msg = "Each step needs a “What happened”.";
      }
      else if (f.type === "updates") {
        $$(".note-row", box).forEach(r => r.classList.toggle("bad", !$("[name=u_text]", r).value.trim() && !!$("[name=u_date]", r).value));
        if (v.some(n => !n.text)) msg = "Each update needs some words.";
      }
      else if (f.type === "rows") {
        const bad = o => f.cols.some(c => (c.need && !o[c.key]) || (c.url && o[c.key] && (!safeUrl(o[c.key]) || emailish(o[c.key]))));
        const rows = $$(".rows-row", box).filter(r => f.cols.some(c => $(`[name="r_${f.name}_${c.key}"]`, r).value.trim()));
        v.forEach((o, i) => rows[i]?.classList.toggle("bad", bad(o)));
        if (v.some(bad)) msg = f.bad || "Each one needs a name and a web link starting with https://";
      }
      else if (f.type === "bars") {
        const rows = $$(".bar-row", box);
        v.forEach((b, i) => rows[i].classList.toggle("bad", !b.label || !(b.target > 0) || (b.current !== null && !(b.current >= 0))));
        if (v.some(b => !b.label || !(b.target > 0))) msg = "Each line needs a name and a goal number above 0.";
        else if (v.some(b => b.current !== null && !(b.current >= 0))) msg = "“So far” numbers can't be below 0.";
      }
    }
    err.textContent = msg;
    err.hidden = !msg;
    box.classList.toggle("bad", !!msg);
    if (msg && !first) first = box;
  }
  return first;
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// params (from the address): a new one's starting values (?page=help&spot=…), and back=/help/ to go back to that page
// on the site when done, as when it was opened from "Photos on this page". plan=1: a new one set to go live at a set
// time, and from=scheduled: back to the Scheduled screen when done.
async function showForm(key, id, params = new URLSearchParams()) {
  const S = SECTIONS[key], isNew = id === "new", plan = isNew && params.has("plan");
  const backTo = (CFG.pages || []).find(p => p.path === params.get("back"));
  const backUrl = backTo ? CFG.base + backTo.path.replace(/^\//, "") : "";
  const listUrl = plan || params.get("from") === "scheduled" ? "#/scheduled" : `#/${key}`, listName = listUrl === "#/scheduled" ? "Scheduled" : S.title;
  const done = () => (backUrl ? location.assign(backUrl) : go(listUrl));
  const [found, partners, herds] = await Promise.all([
    isNew ? [null] : api.list(S.table, `${S.query.replace(/&order=[^&]*/, "")}&id=eq.${encodeURIComponent(id)}`),
    S.fields.some(f => f.type === "partner") ? api.list("partners", "select=id,name,published,feature_ok&order=name.asc") : [],
    key === "animals" ? api.list("animals", "select=herd&herd=not.is.null") : [],
  ]);
  const row = found[0];
  if (!isNew && !row) {
    render(`<a class="back" href="${listUrl}">‹ ${h(listName)}</a><h1>Not found</h1><p class="note">That one wasn't found. It may have been deleted.</p>`);
    return;
  }
  const vals = row || Object.fromEntries(S.fields.map(f => [f.name, params.has(f.name) && ["text", "select", "choice"].includes(f.type) ? params.get(f.name)
    : f.type === "golive" && plan ? tomorrow9()
    : typeof f.dflt === "function" ? f.dflt() : f.dflt ?? (f.type === "toggle" ? false : ["tags", "lines", "bars", "journey", "updates", "rows", "gallery"].includes(f.type) ? [] : null)]));
  const ctx = { partners, vals };
  render(`${backUrl ? `<a class="back" href="${h(backUrl)}">‹ Back to ${h(backTo.title)}</a>` : `<a class="back" href="${listUrl}">‹ ${h(listName)}</a>`}
    <h1>${isNew ? `${plan ? "Plan" : "Add"} ${h(S.one)}` : h(S.titleOf(row))}</h1>
    ${!isNew && row.updated_at ? `<p class="small">Last changed ${h(nice(row.updated_at.slice(0, 10)))}</p>` : ""}
    ${!isNew && S.link ? `<p class="small">Its link: <a href="${h(S.link(row))}" target="_blank" rel="noopener">${h(S.link(row).replace(/^https?:\/\//, ""))}</a>
      <span data-link-note>${!row.published ? "(it works once “Show on the site” is on)" : future(row.publish_at) ? "(it works once it's live)" : ""}</span></p>` : ""}
    <form class="form eform" novalidate>
      ${S.fields.filter(f => !f.more && !f.onSite).map(f => fieldHTML(f, vals[f.name], ctx)).join("")}
      ${S.fields.some(f => f.more) ? `<details class="moreopts"><summary>More options</summary>${S.fields.filter(f => f.more).map(f => fieldHTML(f, vals[f.name], ctx)).join("")}</details>` : ""}
      ${S.fields.some(f => f.onSite) ? `<div class="onsite" role="group" aria-labelledby="onsite-h"><p class="onsite-h" id="onsite-h">On the site</p>${S.fields.filter(f => f.onSite).map(f => fieldHTML(f, vals[f.name], ctx)).join("")}</div>` : ""}
      ${herds.length ? `<datalist id="herds">${[...new Set(herds.map(x => x.herd))].map(x => `<option value="${h(x)}">`).join("")}</datalist>` : ""}
      <p class="formmsg err-msg" role="alert"></p>
      <div class="savebar"><button class="btn royal" type="submit">${isNew ? "Add" : "Save changes"}</button><a class="btn ghost" href="${backUrl ? h(backUrl) : listUrl}">Cancel</a></div>
    </form>
    ${isNew ? "" : S.noDelete ? `<p class="small danger">${h(S.noDelete)}</p>` : `<div class="danger"><button class="linkbtn" type="button" data-act="delete">Delete this ${h(S.one)}</button></div>`}`);

  const form = $(".eform", app), linkNote = $("[data-link-note]", app);
  if (linkNote && S.built && row.published && !future(row.publish_at)) S.built(row).then(ok => {
    linkNote.textContent = ok ? "✓ Its link preview is ready." : "Its link preview is being made, usually within 15 minutes of it going live. The link works already.";
  });
  // photos show their framing, in the shape they have on the site
  const shapePics = () => { $$(".pf-pic[data-shape]", form).forEach(p => { p.style.aspectRatio = p.dataset.shape; }); showFrames(form); };
  shapePics();
  const refresh = () => {
    const v = readForm(form, S.fields);
    for (const f of S.fields) if (f.when) $(`[data-f="${f.name}"]`, form).hidden = !f.when(v);
    for (const f of S.fields.filter(x => x.type === "golive")) $(`[data-f="${f.name}"] [data-at]`, form).hidden = $(`input[name="${f.name}_how"]:checked`, form)?.value !== "at";
    // reframing a photo that came with the site, while nothing has been put in its place
    for (const f of S.fields.filter(x => x.current)) {
      const b = $(`[data-use-current="${f.name}"]`, form), cur = f.current(v);
      b.hidden = !cur?.src || $$(`[data-gallery="${f.name}"] .gal-item`, form).length > 0;
    }
  };
  refresh();
  form.addEventListener("input", () => { dirty = true; refresh(); });
  form.addEventListener("change", e => {
    dirty = true;
    const f = S.fields.find(x => x.name === e.target.name && x.onPick);
    if (f && e.target.checked) f.onPick(e.target.value, form.elements);
    // "At a set time" starts at 9 tomorrow morning
    const g = S.fields.find(x => x.type === "golive" && e.target.name === x.name + "_how");
    if (g && e.target.value === "at" && !form.elements[g.name].value) form.elements[g.name].value = localInput(tomorrow9());
    // a dropdown whose choices depend on this one (the spots on the page picked) starts again
    for (const d of S.fields.filter(x => x.dependsOn === e.target.name)) form.elements[d.name].innerHTML = selectOpts(d, d.options(readForm(form, S.fields)), "");
    refresh();
  });
  // moving and zooming a photo in its frame (openFramer); the framing goes in the form until Save
  const reframe = async (url, shapes, cur, apply) => {
    const fr = await openFramer({ url, shapes, frame: cur });
    if (fr === undefined) return; // cancelled
    apply(fr);
    dirty = true;
  };
  const setItemFrame = (li, fr) => {
    if (fr) li.dataset.frame = JSON.stringify(fr); else delete li.dataset.frame;
    const img = $("img", li); frameView(img, fr);
  };
  form.addEventListener("click", async e => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.frameBtn) {
      const f = S.fields.find(x => x.name === t.dataset.frameBtn), box = form.elements[f.frame];
      return reframe(form.elements[f.name].value, f.shapes, box.value ? JSON.parse(box.value) : null, fr => {
        box.value = fr ? JSON.stringify(fr) : "";
        frameView($(`[data-f="${f.name}"] .pf-pic img`, form), fr);
      });
    }
    if (t.hasAttribute("data-gal-frame")) {
      const li = t.closest(".gal-item"), f = S.fields.find(x => x.name === li.closest("[data-gallery]").dataset.gallery);
      const i = $$(".gal-item", li.parentElement).indexOf(li), v = readForm(form, S.fields);
      return reframe(li.dataset.url, f.shapes(v, i), li.dataset.frame ? JSON.parse(li.dataset.frame) : null, fr => setItemFrame(li, fr));
    }
    if (t.dataset.useCurrent) { // the photo that came with the site, in the gallery, ready to frame
      const f = S.fields.find(x => x.name === t.dataset.useCurrent), cur = f.current(readForm(form, S.fields));
      const list = $(`[data-gallery="${f.name}"]`, form);
      list.insertAdjacentHTML("beforeend", altItem({ url: cur.src, alt: cur.alt || "" }));
      refresh();
      const li = list.lastElementChild;
      return reframe(cur.src, f.shapes(readForm(form, S.fields), 0), null, fr => setItemFrame(li, fr));
    }
    if (t.dataset.today) { form.elements[t.dataset.today].value = today(); dirty = true; return; }
    if (t.hasAttribute("data-bar-add")) { $(".bars", form).insertAdjacentHTML("beforeend", barRow({})); $(".bars .bar-row:last-child input", form).focus(); dirty = true; return; }
    if (t.hasAttribute("data-bar-remove")) { t.closest(".bar-row").remove(); dirty = true; return; }
    if (t.dataset.rowAdd) {
      const f = S.fields.find(x => x.name === t.dataset.rowAdd), list = $(`[data-rows-of="${f.name}"]`, form);
      list.insertAdjacentHTML("beforeend", rowsRow(f, {})); $(".rows-row:last-child input", list).focus(); dirty = true; return;
    }
    if (t.hasAttribute("data-row-remove")) { t.closest(".rows-row").remove(); dirty = true; return; }
    if (t.hasAttribute("data-gal-remove")) { t.closest(".gal-item").remove(); dirty = true; return; }
    if (t.hasAttribute("data-gal-left") || t.hasAttribute("data-gal-right")) {
      const li = t.closest(".gal-item"), left = t.hasAttribute("data-gal-left"), other = left ? li.previousElementSibling : li.nextElementSibling;
      if (other) { left ? other.before(li) : other.after(li); t.focus(); dirty = true; }
      return;
    }
    if (t.hasAttribute("data-step-add")) { $(".steps-ed", form).insertAdjacentHTML("beforeend", stepRow({})); $(".steps-ed .step-row:last-child input", form).focus(); dirty = true; return; }
    if (t.hasAttribute("data-step-remove")) { t.closest(".step-row").remove(); dirty = true; return; }
    if (t.hasAttribute("data-note-add")) { $(".notes-ed", form).insertAdjacentHTML("afterbegin", noteRow({ date: today() })); $(".notes-ed .note-row:first-child textarea", form).focus(); dirty = true; return; }
    if (t.hasAttribute("data-note-remove")) { t.closest(".note-row").remove(); dirty = true; return; }
    if (t.hasAttribute("data-step-up") || t.hasAttribute("data-step-down") || t.hasAttribute("data-row-up") || t.hasAttribute("data-row-down")) {
      const r = t.closest(".step-row"), up = t.hasAttribute("data-step-up") || t.hasAttribute("data-row-up"), other = up ? r.previousElementSibling : r.nextElementSibling;
      if (other) { up ? other.before(r) : other.after(r); t.focus(); dirty = true; }
      return;
    }
    if (t.hasAttribute("data-step-fill")) {
      // a starting point from the dates on the form; they can be edited or removed after
      const el = form.elements, status = $('input[name="status"]:checked', form)?.value;
      const who = el.partner_id?.value ? el.partner_id.selectedOptions[0].text.replace(/ \(hidden\)$/, "") : "";
      const steps = [];
      if (el.featured_on?.value) steps.push({ label: "Featured", detail: "Video posted", date: el.featured_on.value });
      if (status === "adopted") steps.push({ label: "Adopted", detail: who ? `Through ${who}` : "", date: el.adopted_on?.value || "" });
      else if (status) steps.push({ label: status === "unknown" ? "Lost contact" : label(STATUS, status), detail: who ? `${{ looking: "With", foster: "With", sanctuary: "At", unknown: "Last known with" }[status] || "Through"} ${who}` : "" });
      if (!steps.length) { toast("Add the video date or a status first."); return; }
      $(".steps-ed", form).insertAdjacentHTML("beforeend", steps.map(stepRow).join(""));
      dirty = true;
      return;
    }
    if (t.dataset.photoRemove) {
      const name = t.dataset.photoRemove, f = S.fields.find(x => x.name === name);
      form.elements[name].value = "";
      if (f.frame) { form.elements[f.frame].value = ""; $(`[data-frame-btn="${name}"]`, form).hidden = true; }
      $(".pf-pic", form).innerHTML = "<span>No photo yet</span>";
      $(".pick", form).firstChild.textContent = "Choose a photo";
      t.hidden = true; dirty = true; refresh();
    }
  });
  $$("[data-photo]", form).forEach(inp => inp.addEventListener("change", async () => {
    const file = inp.files[0];
    if (!file) return;
    const f = S.fields.find(x => x.name === inp.dataset.photo), pic = $(".pf-pic", form);
    pic.innerHTML = "<span>Getting the photo ready…</span>";
    try {
      const { url } = await upload(file, f.folder, form.elements.name?.value || form.elements.title?.value || f.folder, { alpha: !!f.alpha });
      form.elements[f.name].value = url;
      pic.innerHTML = `<img src="${h(url)}" alt="New photo">`;
      $(".pick", form).firstChild.textContent = "Change photo";
      $("[data-photo-remove]", form).hidden = false;
      if (f.frame) { form.elements[f.frame].value = ""; $(`[data-frame-btn="${f.name}"]`, form).hidden = false; } // a new photo starts centered
      dirty = true; refresh();
      toast("Photo added. Tap Save to keep it.");
    } catch (err) {
      const cur = photoUrl(form.elements[f.name].value);
      pic.innerHTML = cur ? `<img src="${h(cur)}" alt="Current photo">` : "<span>No photo yet</span>";
      if (err instanceof SignedOut) return route();
      toast(err.message, true);
    } finally { inp.value = ""; }
  }));

  // several photos at once, one after another, each shrunk and cleaned like any photo
  $$("[data-gallery-add]", form).forEach(inp => inp.addEventListener("change", async () => {
    const f = S.fields.find(x => x.name === inp.dataset.galleryAdd), list = $(`[data-gallery="${f.name}"]`, form), status = $(".gal-status", list.parentElement);
    const folder = typeof f.folder === "function" ? f.folder(readForm(form, S.fields)) : f.folder;
    const files = [...inp.files], room = (f.max || 40) - $$(".gal-item", list).length;
    if (files.length > room) toast(room > 0 ? `Only ${room} more photo${room === 1 ? "" : "s"} fit, so the rest were skipped.` : `That's the most photos one can have (${f.max || 40}).`, true);
    let done = 0;
    try {
      for (const file of files.slice(0, Math.max(room, 0))) {
        status.textContent = `Adding photo ${done + 1} of ${Math.min(files.length, room)}…`;
        const { url, w, h: ht } = await upload(file, folder, form.elements.title?.value || folder.split("/").pop());
        list.insertAdjacentHTML("beforeend", f.alt ? altItem({ url, w, h: ht }) : galItem(url, null, !!f.frames));
        done++; dirty = true;
      }
      if (done) toast(`${done === 1 ? "Photo" : done + " photos"} added. Tap Save to keep ${done === 1 ? "it" : "them"}.`);
    } catch (err) {
      if (err instanceof SignedOut) return route();
      toast(err.message, true);
    } finally { inp.value = ""; status.textContent = ""; }
  }));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const v = readForm(form, S.fields), out = $(".formmsg", form), btn = $(".savebar .btn", form);
    const bad = validate(form, S.fields, v);
    if (bad) { bad.closest("details")?.setAttribute("open", ""); out.textContent = "Please fix the highlighted fields."; bad.scrollIntoView({ block: "center" }); $("input,textarea,select", bad)?.focus({ preventScroll: true }); return; }
    const patch = {};
    for (const f of S.fields) if (f.type !== "bars" && (isNew || !same(v[f.name], row[f.name]))) patch[f.name] = v[f.name];
    for (const k of S.fields.flatMap(f => [f.frame, f.frames]).filter(Boolean)) if (isNew || !same(v[k] || null, row[k] || null)) patch[k] = v[k] ?? null; // framings
    S.prepare?.(v, row, patch);
    btn.disabled = true; btn.textContent = "Saving…"; out.textContent = "";
    try {
      let saved = row;
      if (isNew) {
        const data = S.beforeAdd ? S.beforeAdd(patch) : patch;
        try { saved = await api.add(S.table, data); }
        catch (err) { if (err.code !== "23505" || !data.slug) throw err; saved = await api.add(S.table, { ...data, slug: data.slug + "-" + Date.now().toString(36).slice(-4) }); }
      } else if (Object.keys(patch).length) saved = await api.save(S.table, row.id, patch);
      await S.afterSave?.(saved, v, row);
      if (!isNew && S.fields.some(f => (f.type === "photo" || f.type === "gallery") && f.name in patch)) tidyPhotosNow(true); // a replaced or removed photo goes
      dirty = false;
      toast(future(saved?.publish_at) && saved.published ? `Scheduled ✓ It goes live ${niceAt(saved.publish_at)}.` : isNew ? "Added ✓" : "Saved ✓");
      done();
    } catch (err) {
      if (err instanceof SignedOut) return route();
      out.textContent = err.message;
      btn.disabled = false; btn.textContent = isNew ? "Add" : "Save changes";
    }
  });

  $('[data-act="delete"]', app)?.addEventListener("click", async () => {
    if (!confirm(`Delete “${S.titleOf(row)}”?\n\nYou can bring it back from Recently deleted for 90 days. To just hide it, turn off “Show on the site” instead.`)) return;
    try { await api.drop(S.table, row.id); dirty = false; toast("Deleted"); done(); }
    catch (err) { if (err instanceof SignedOut) return route(); toast(err.message, true); }
  });
}

/* ---------- scheduled ----------
   Everything with a time to go live (publish_at), from every section: what's coming up, and what went live this past
   week. The database keeps each one from visitors until its time, so it goes live on its own; within 5 minutes, phones
   with notifications on get one saying so (the announce-scheduled job, which asks notify-message to send it). */
const wontShow = (key, r) => (!r.published ? "“Show on the site” is off, so it won't go live. Open it to turn that on."
  : key === "animals" && !r.people_ok ? "“Everyone shown or named has OK'd it” is off, so it won't go live."
  : key === "partners" && !r.feature_ok ? "“They've said yes to being featured” is off, so it won't go live." : "");
const kindOf = S => S.kind || S.one[0].toUpperCase() + S.one.slice(1);
async function showScheduled() {
  const since = encodeURIComponent(new Date(Date.now() - 7 * 864e5).toISOString()), keys = Object.keys(SECTIONS);
  const lists = await Promise.all(keys.map(k => api.list(SECTIONS[k].table, `${SECTIONS[k].query.replace(/&order=[^&]*/, "")}&publish_at=gte.${since}`)));
  const all = keys.flatMap((k, i) => lists[i].map(r => ({ k, r }))), at = x => new Date(x.r.publish_at).getTime(), now = Date.now();
  const soon = all.filter(x => at(x) > now).sort((a, b) => at(a) - at(b)), went = all.filter(x => at(x) <= now).sort((a, b) => at(b) - at(a));
  const name = ({ k, r }) => SECTIONS[k].titleOf(r) || "Untitled";
  render(`<a class="back" href="#/">‹ Start</a>
    <div class="lhead"><h1>Scheduled</h1><a class="btn royal" href="#/squawk/new?plan=1">+ Plan a post</a></div>
    <p class="lede">Things set to go live on their own. Each one shows on the site at its time, and phones with notifications on get one saying it's live.</p>
    <h2 class="sub">Coming up</h2>
    ${soon.length ? `<ul class="todo sched">${soon.map(x => {
      const S = SECTIONS[x.k], off = wontShow(x.k, x.r);
      return `<li${off ? ' class="off"' : ""}><span class="kind">${S.icon} ${h(kindOf(S))}</span><b>${h(name(x))}</b>
        <small>Goes live ${h(niceAt(x.r.publish_at))}, ${h(inTime(x.r.publish_at))}</small>${off ? `<small class="warnline">${h(off)}</small>` : ""}
        <div class="btns"><a class="btn royal sm" href="#/${x.k}/${h(x.r.id)}?from=scheduled">Open</a>${off ? "" : `<button class="btn ghost sm" type="button" data-act="live-now" data-t="${h(S.table)}" data-id="${h(x.r.id)}" data-name="${h(name(x))}">Put it on the site now</button>`}</div></li>`;
    }).join("")}</ul>` : `<p class="allgood">Nothing scheduled. Tap “Plan a post” to write one ahead.</p>`}
    <h2 class="sub">Plan something else</h2>
    <p class="small">Fill it in now and pick when it goes live. Plan as many as you like, one after another.</p>
    <div class="tiles">${keys.filter(k => k !== "squawk").map(k => `<a class="tile" href="#/${k}/new?plan=1"><span class="ic" aria-hidden="true">${SECTIONS[k].icon}</span><b>${h(SECTIONS[k].title)}</b></a>`).join("")}</div>
    ${went.length ? `<h2 class="sub">Went live this past week</h2>
    <ul class="rows">${went.map(x => `<li><a class="row" href="#/${x.k}/${h(x.r.id)}?from=scheduled"><span class="thumb" aria-hidden="true">${SECTIONS[x.k].icon}</span>
      <span class="rt"><b>${h(name(x))}</b><small>${h(kindOf(SECTIONS[x.k]))} · ${h(niceAt(x.r.publish_at))}</small></span><span class="chev" aria-hidden="true">›</span></a></li>`).join("")}</ul>` : ""}
    <p class="small pushline" id="pushline"></p>`);
  showPushLine();
}

/* ---------- settings ---------- */
// Everything about this phone or computer and the account, in one place.
const GUIDE = "https://github.com/DJ-JackJack/Rescue-Site-Build/blob/main/docs/editing-guide.md";
async function showSettings() {
  let off = false;
  try { off = localStorage.getItem(NOCOUNT) === "1"; } catch {}
  render(`<a class="back" href="#/">‹ Start</a><h1>Settings</h1>
    <h2 class="sub">Phone notifications</h2>
    <div id="pushbox"></div>
    <h2 class="sub">Visitor counts</h2>
    <div class="card vdev"><p class="small">Visits from a phone or computer that's signed in here never count. ${off ? "This one is also skipped when signed out." : "When signed out, this one counts like any visitor."}</p>
      <div class="btns"><button class="btn ghost sm" type="button" data-act="nocount">${off ? "Count it again when signed out" : "Also skip it when signed out"}</button></div></div>
    <h2 class="sub">Help</h2>
    <p><a href="${GUIDE}" target="_blank" rel="noopener">How to use the editor <span class="ext" aria-hidden="true">↗</span></a></p>
    <h2 class="sub">Account</h2>
    <div class="card"><p class="small">Signed in as <b>${h(session?.email)}</b>.</p><div class="btns"><button class="btn ghost sm" type="button" data-act="signout">Sign out</button></div></div>`);
  showPushBox();
}

/* ---------- messages ---------- */
const DETAIL = { shelter: "Shelter or rescue", want: "Interested in", program: "Program", city: "City", link: "Link", dog: "Dog", rescue: "Rescue",
  kind: "Asking for", video: "Video", answer: "Answer", mention: "OK to say their name in a video" };
// the partner form's checkboxes, in words
const WANT = { features: "Adoption features", goal: "A shelter goal", sniffari: "A Sniffari listing", events: "Event coverage", series: "A video series", coloring: "Coloring pages" };
const detailHTML = (k, x) => {
  if (k === "want") x = [].concat(x).map(w => WANT[w] || w);
  const text = Array.isArray(x) ? x.join(", ") : typeof x === "object" ? JSON.stringify(x) : String(x);
  return (k === "link" || k === "video") && safeUrl(text) ? `<a href="${h(safeUrl(text))}" target="_blank" rel="noopener">${h(text)}</a>` : h(text);
};
const when = ts => {
  const d = new Date(ts), days = Math.round((new Date(today()) - new Date(d.toLocaleDateString("en-CA"))) / 864e5);
  const t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return days === 0 ? `Today, ${t}` : days === 1 ? `Yesterday, ${t}` : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};
async function showMessages(view) {
  const rows = await api.list("messages", "select=*&order=created_at.desc&limit=300");
  const list = rows.filter(m => view === "all" || (view === "done" ? m.handled : !m.handled));
  const tabs = [["new", `New (${rows.filter(m => !m.handled).length})`], ["done", "Done"], ["all", "All"]];
  render(`<a class="back" href="#/">‹ Start</a><h1>Messages</h1>
    <p class="lede">Everything sent through the forms on the site.</p>
    <p class="small pushline" id="pushline"></p>
    <div class="fchips" role="group" aria-label="Show">${tabs.map(([v, l]) => `<a href="#/messages/${v}" aria-current="${v === view}">${h(l)}</a>`).join("")}</div>
    ${list.length ? `<ul class="msgs">${list.map(m => {
      const mail = encodeURIComponent(m.email).replace(/%40/g, "@");
      const det = Object.entries(m.details || {}).filter(([, x]) => x !== null && x !== "" && !(Array.isArray(x) && !x.length));
      return `<li class="msg${m.handled ? " done" : ""}">
        <div class="mtop"><span class="chip c-topic">${h(TOPICS[m.topic] || m.topic)}</span><time datetime="${h(m.created_at)}">${h(when(m.created_at))}</time></div>
        <h2>${h(m.name || "No name given")}</h2>
        <p class="memail">${h(m.email)}</p>
        ${m.body ? `<p class="mbody">${h(m.body)}</p>` : ""}
        ${det.length ? `<dl class="mdet">${det.map(([k, x]) => `<dt>${h(DETAIL[k] || k)}</dt><dd>${detailHTML(k, x)}</dd>`).join("")}</dl>` : ""}
        ${m.page ? `<p class="small">Sent from ${h(m.page)}</p>` : ""}
        <div class="btns"><a class="btn royal sm" href="mailto:${h(mail)}?subject=${encodeURIComponent("Re: your message to TheTerr0rTw!ns")}">Reply by email</a>
          ${m.handled ? `<button class="btn ghost sm" type="button" data-act="msg-undo" data-id="${h(m.id)}">Move back to new</button>` : `<button class="btn ghost sm" type="button" data-act="msg-done" data-id="${h(m.id)}">Mark done</button>`}
          <button class="linkbtn" type="button" data-act="msg-delete" data-id="${h(m.id)}">Delete</button></div></li>`;
    }).join("")}</ul>` : `<p class="allgood">${view === "new" ? "No new messages ✓" : "Nothing here."}</p>`}`);
  badge(rows.filter(m => !m.handled).length);
  showPushLine();
}

// Reaction videos: links people sent through the Send a Video page for Taea to react to (video_submissions). Only
// editors can see them, and nothing here shows on the site. Ones marked done are deleted 90 days later.
async function showReactions(view) {
  const rows = await api.list("video_submissions", "select=*&order=created_at.desc&limit=300");
  const list = rows.filter(v => view === "all" || (view === "done" ? v.handled : !v.handled));
  const tabs = [["new", `New (${rows.filter(v => !v.handled).length})`], ["done", "Done"], ["all", "All"]];
  render(`<a class="back" href="#/">‹ Start</a><h1>Reaction videos</h1>
    <p class="lede">Videos sent through the Send a Video page for you to react to. Nothing here shows on the site. Ones you mark done are deleted 90 days later.</p>
    <div class="fchips" role="group" aria-label="Show">${tabs.map(([v, l]) => `<a href="#/reactions/${v}" aria-current="${v === view}">${h(l)}</a>`).join("")}</div>
    ${list.length ? `<ul class="msgs">${list.map(v => {
      const link = safeUrl(v.video_url), mail = encodeURIComponent(v.email).replace(/%40/g, "@");
      const det = [["Made by", v.made_by], ["Credit them as", v.credit || "No name given"], ["Link", v.video_url]].filter(([, x]) => x);
      return `<li class="msg${v.handled ? " done" : ""}">
        <div class="mtop"><span class="chip c-topic">Video</span><time datetime="${h(v.created_at)}">${h(when(v.created_at))}</time></div>
        <h2>${h(v.credit || v.made_by || "No name given")}</h2>
        <p class="memail">${h(v.email)}</p>
        ${v.note ? `<p class="mbody">${h(v.note)}</p>` : ""}
        <dl class="mdet">${det.map(([k, x]) => `<dt>${h(k)}</dt><dd>${k === "Link" && link ? `<a href="${h(link)}" target="_blank" rel="noopener">${h(clip(x, 80))}</a>` : h(x)}</dd>`).join("")}</dl>
        <p class="small">✓ They made it, or have the maker's OK. ✓ OK to react to it and show parts of it.</p>
        ${v.handled && v.handled_at ? `<p class="small">Marked done ${h(niceDay(v.handled_at))}.</p>` : ""}
        <div class="btns">${link ? `<a class="btn royal sm" href="${h(link)}" target="_blank" rel="noopener">Watch it ↗</a>` : ""}
          <a class="btn ghost sm" href="mailto:${h(mail)}?subject=${encodeURIComponent("About the video you sent TheTerr0rTw!ns")}">Ask them a question</a>
          ${v.handled ? `<button class="btn ghost sm" type="button" data-act="vid-undo" data-id="${h(v.id)}">Move back to new</button>` : `<button class="btn ghost sm" type="button" data-act="vid-done" data-id="${h(v.id)}">Mark done</button>`}
          <button class="linkbtn" type="button" data-act="vid-delete" data-id="${h(v.id)}">Delete</button></div></li>`;
    }).join("")}</ul>` : `<p class="allgood">${view === "new" ? "No new videos ✓" : "Nothing here."}</p>`}`);
}

/* ---------- notifications ---------- */
// Phone notifications for new messages, and for things that went live at their set time (Web Push). This device signs
// up with its browser's push service, the sign-up is saved in push_subscriptions, and the notify-message function
// sends to it when a message comes in or something scheduled goes live.
// sw.js (next to this page) shows them. iPhones and iPads need the editor added to the Home Screen first.
const NOTIFY = `${API}/functions/v1/notify-message`;
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const onHomeScreen = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const keyBytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0));
const deviceName = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? "iPhone" : apple() ? "iPad" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Computer"; };
async function notifyCall(body, signedIn) {
  let r;
  try { r = await fetch(NOTIFY, { method: "POST", headers: { "Content-Type": "application/json", ...(signedIn ? { Authorization: `Bearer ${await token()}` } : {}) }, body: JSON.stringify(body) }); }
  catch { throw new Error("Can't reach the notification service. Check your connection and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "The notification service had a problem. Please try again.");
  return j;
}
const swReady = canPush() ? navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => null) : Promise.resolve(null);
async function currentSub() { const reg = await swReady; return (await reg?.pushManager.getSubscription()) || null; }
async function keepSub(sub) {
  const j = sub.toJSON();
  await db("POST", "push_subscriptions?on_conflict=endpoint", { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, email: (session?.email || "").toLowerCase(), device: deviceName() }, "resolution=merge-duplicates,return=minimal");
}
let pushKey = null;
async function turnOnPush() {
  // asked straight away, while the tap still counts: phones only show the question in answer to a tap
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(perm === "denied" ? "Notifications are blocked for this site. Allow them in your phone's settings, then try again." : "Notifications weren't allowed. Tap Turn on again and choose Allow.");
  const reg = await swReady;
  if (!reg) throw new Error("This browser can't set up notifications here.");
  pushKey ??= (await notifyCall({ action: "key" })).key;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(pushKey) }));
  await keepSub(sub);
}
async function turnOffPush() {
  const sub = await currentSub();
  if (!sub) return;
  await db("DELETE", `push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, undefined, "return=minimal");
  await sub.unsubscribe();
}
async function showPushBox() {
  const box = $("#pushbox", app);
  if (!box) return;
  const card = (title, text, buttons = "") => { box.innerHTML = `<div class="card pushbox"><h2>${title}</h2><p class="small">${text}</p>${buttons ? `<div class="btns">${buttons}</div>` : ""}</div>`; };
  if (!canPush()) {
    return apple() && !onHomeScreen()
      ? card("🔔 Get phone notifications", "On iPhone and iPad, first add the editor to your Home Screen: tap <b>Share</b>, then <b>Add to Home Screen</b>. Open the editor from that icon, come back here and turn notifications on.")
      : card("🔔 Notifications", "This browser can't show notifications. Try Chrome, or Safari with the editor added to the Home Screen.");
  }
  if (Notification.permission === "denied") return card("🔔 Notifications are blocked", "This phone or computer has blocked notifications for this site. Allow them in its settings (under this browser, or the Site editor app), then come back here.");
  const sub = await currentSub().catch(() => null);
  if (sub && Notification.permission === "granted") {
    return card("🔔 Notifications are on", "This device gets a notification when someone sends a message (it shows the topic and their name, never the message itself), and when something you scheduled goes live.",
      `<button class="btn ghost sm" type="button" data-act="push-test">Send a test</button><button class="linkbtn" type="button" data-act="push-off">Turn off on this device</button>`);
  }
  card("🔔 Get phone notifications", "Get a notification on this device whenever someone sends a message (it shows the topic and their name, never the message itself), and when something you scheduled goes live. Turn it on for each phone or computer you want them on.",
    `<button class="btn royal sm" type="button" data-act="push-on">Turn on notifications</button>`);
  if (!pushKey) notifyCall({ action: "key" }).then(j => { pushKey = j.key; }).catch(() => {}); // ready before the tap
}
// On Messages and Scheduled, a line saying whether this device gets notifications; they're set up in Settings.
async function showPushLine() {
  const el = $("#pushline", app);
  if (!el) return;
  const on = canPush() && Notification.permission === "granted" && !!(await currentSub().catch(() => null));
  el.innerHTML = on ? `🔔 Notifications are on for this device. <a href="#/settings">Settings</a>`
    : `🔔 Get a notification on this device for new messages and things going live: <a href="#/settings">turn them on in Settings</a>.`;
}
// On the start screen, while this device isn't getting notifications, a reminder to set them up in Settings (each
// phone needs its own, so a new phone starts without them). "Not on this device" hides it on this device, and so does
// turning them off in Settings on purpose; turning them on clears that.
const NAG_OFF = "tt-push-nag-off";
const nagOff = on => { try { on ? localStorage.setItem(NAG_OFF, "1") : localStorage.removeItem(NAG_OFF); } catch {} };
async function showPushNag() {
  const el = $("#pushnag", app);
  if (!el) return;
  try { if (localStorage.getItem(NAG_OFF)) return; } catch {}
  let text;
  if (canPush()) {
    if (Notification.permission === "granted" && (await currentSub().catch(() => null))) return;
    text = Notification.permission === "denied" ? "Notifications are blocked on this device, so new messages won't show up here." : "This device isn't getting notifications for new messages.";
  } else if (apple() && !onHomeScreen()) text = "To get notifications for new messages on this iPhone or iPad, add the editor to your Home Screen first.";
  else return; // this browser can't show them at all
  if (!el.isConnected) return;
  el.innerHTML = `<div class="card pushnag"><p><b>🔔 ${h(text)}</b> Each phone needs its own, so a new phone starts without them.</p>
    <div class="btns"><a class="btn royal sm" href="#/settings">Set them up in Settings</a><button class="linkbtn" type="button" data-act="push-nag-off">Not on this device</button></div></div>`;
}
// The number of new messages on the app icon, where the phone supports it.
const badge = n => { try { (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch?.(() => {}); } catch {} };
navigator.serviceWorker?.addEventListener("message", e => { if (["#/messages", "#/scheduled"].includes(e.data?.go)) go(e.data.go); });
let subChecked = false; // once per visit, make sure this device's sign-up is still saved
const recheckSub = () => { if (subChecked || !canPush()) return; subChecked = true; currentSub().then(s => s && Notification.permission === "granted" && keepSub(s)).catch(() => {}); };

/* ---------- page wording ---------- */
// Every piece of wording on the site, listed by the build (CFG.textDefaults, see site/wording.mjs): page text,
// photo descriptions and form hints, page titles and descriptions, longer blocks, and the phrases site.js writes
// (js.*). Saved wording lives in site_text by key; an empty body means "use the original words".
const WORDS = CFG.textDefaults || [], AREAS = CFG.areas || [];
const PHRASE_GROUPS = {
  goal: "Shelter goals", status: "Animal labels", count: "Animal counts", animal: "Happy Tales", stat: "The adoption number",
  journey: "An animal's journey (the pop-up)", rescue: "Rescues", horse: "Willow Woods horses", event: "Events",
  spotlight: "Animal Story Spotlight", squawk: "Twin Squawk", collab: "Working together", program: "Sniffari programs", foster: "Foster programs", adventure: "Our day outs", video: "Day-out videos", place: "Dog-friendly places", help: "Help listings",
  form: "Contact forms", failed: "When part of a page can't load", games: "The Alliance games",
};
const clip = (s, n = 60) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const areaTitle = scope => AREAS.find(a => a.scope === scope)?.title || scope;
const drafts = new Map(); // key → words typed but not saved yet

function wordItem(w, saved, showArea) {
  const cur = drafts.get(w.key) ?? saved[w.key]?.body ?? w.text, changed = !!saved[w.key];
  const id = "w-" + w.key.replace(/[^a-z0-9-]/gi, "-");
  const rows = w.multi ? 10 : Math.min(8, Math.max(1, Math.ceil(cur.length / 34)));
  const where = [w.label || w.kind, w.ctx && `under “${clip(w.ctx, 50)}”`].filter(Boolean).join(", ");
  return `<div class="witem${changed ? " changed" : ""}" data-key="${h(w.key)}">
    <label class="wlab" for="${id}">${showArea ? `<b>${h(areaTitle(w.scope))}</b>` : ""}<span>${h(where)}</span>${changed ? `<span class="flag">Changed</span>` : ""}</label>
    <textarea id="${id}" rows="${rows}" maxlength="6000" spellcheck="true">${h(cur)}</textarea>
    ${w.part ? `<p class="hint">Part of: “${h(clip(w.part, 200))}”</p>` : ""}
    ${/\{\w+\}/.test(w.text) ? `<p class="hint">Words in {curly brackets} are filled in by the site. Keep them where they should go.</p>` : ""}
    ${w.multi ? `<p class="hint">A blank line starts a new paragraph. Start a line with ## to make it a heading.</p>` : ""}
    ${changed ? `<p class="small worig">Original: “${h(clip(w.text, 200))}” <button class="linkbtn plain" type="button" data-orig="${h(w.key)}">Use the original</button></p>` : ""}
  </div>`;
}

async function showText(scope) {
  const rows = await api.list("site_text", "select=key,body,updated_at");
  const saved = Object.fromEntries(rows.filter(r => r.body && r.body.trim()).map(r => [r.key, { ...r, body: r.body.trim() }]));
  const area = scope && AREAS.find(a => a.scope === scope);
  if (scope && !area) return go("#/text");
  drafts.clear();
  const known = new Set(WORDS.map(w => w.key));
  const saveBar = `<div class="savebar wsave" hidden><button class="btn royal" type="button" data-act="w-save">Save changes</button></div>`;
  if (!area) {
    const orphans = Object.keys(saved).filter(k => !known.has(k));
    render(`<div id="wscreen"><a class="back" href="#/">‹ Start</a><h1>Wording</h1>
      <p class="lede">Change any wording on the site. Pick a page, or search for the words you want to change.</p>
      <label class="sr" for="wfind">Search all the wording</label><input class="search" id="wfind" type="search" placeholder="Search all the wording" autocomplete="off">
      <div id="wresults" class="wlist"></div>
      <h2 class="sub">Or pick a page</h2>
      <ul class="rows warea">${AREAS.map(a => {
        const all = WORDS.filter(w => w.scope === a.scope), c = all.filter(w => saved[w.key]).length;
        return `<li><a class="row" href="#/text/${h(a.scope)}"><span class="rt"><b>${h(a.title)}</b><small>${plural(all.length, "piece")} of wording${c ? ` · ${c} changed` : ""}</small></span><span class="chev" aria-hidden="true">›</span></a></li>`;
      }).join("")}</ul>
      <p class="small">Animals, shelter goals, rescues, events, Sniffari programs and help listings are changed in their own tiles on the start screen.</p>
      ${orphans.length ? `<div class="card worphans"><h2>Saved wording that's no longer on the site</h2>
        <p class="small">The words these replaced have since been changed on the site itself, so they don't show anywhere. Clear them, or copy the words to where they belong now.</p>
        <ul>${orphans.map(k => `<li><span>“${h(clip(saved[k].body, 140))}”</span> <button class="linkbtn" type="button" data-act="w-clear" data-key="${h(k)}">Clear</button></li>`).join("")}</ul></div>` : ""}
      ${saveBar}</div>`);
    const box = $("#wresults"), find = $("#wfind");
    let timer;
    find.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const q = find.value.trim().toLowerCase();
        if (q.length < 2) { box.innerHTML = ""; return; }
        const hits = WORDS.filter(w => (drafts.get(w.key) ?? saved[w.key]?.body ?? w.text).toLowerCase().includes(q) || w.text.toLowerCase().includes(q));
        box.innerHTML = hits.length
          ? hits.slice(0, 40).map(w => wordItem(w, saved, true)).join("") + (hits.length > 40 ? `<p class="small">${hits.length - 40} more. Type a few more words to narrow it down.</p>` : "")
          : `<p class="allgood">No wording matches “${h(find.value.trim())}”.</p>`;
      }, 150);
    });
  } else {
    let items = WORDS.filter(w => w.scope === scope);
    const changedCount = items.filter(w => saved[w.key]).length;
    let filter = "all";
    try { filter = sessionStorage.getItem("wf") === "changed" && changedCount ? "changed" : "all"; } catch {}
    const lede = scope === "js" ? "Words the site writes as pages load: labels, counts, empty lists and form replies."
      : scope === "all" ? "The menu, footer and contact form. They're the same on every page." : "Everything on this page, from top to bottom.";
    const list = () => {
      const shown = filter === "changed" ? items.filter(w => saved[w.key]) : items;
      let group = "";
      return shown.map(w => {
        if (scope !== "js") return wordItem(w, saved);
        const g = w.key.split(".")[1], head = g !== group ? `<h2 class="sub">${h(PHRASE_GROUPS[g] || g)}</h2>` : "";
        group = g;
        return head + wordItem(w, saved);
      }).join("");
    };
    render(`<div id="wscreen"><a class="back" href="#/text">‹ Wording</a>
      <div class="lhead"><h1>${h(area.title)}</h1>${area.path ? `<a class="btn ghost sm" href="${h(CFG.base + area.path.replace(/^\//, ""))}" target="_blank" rel="noopener">See the page <span class="ext" aria-hidden="true">↗</span></a>` : ""}</div>
      <p class="lede">${h(lede)} Change what you like, then tap <b>Save changes</b>. To go back to the original words, empty the box.</p>
      ${changedCount ? `<div class="fchips" role="group" aria-label="Show"><button type="button" data-wf="all" aria-pressed="${filter === "all"}">Everything</button><button type="button" data-wf="changed" aria-pressed="${filter === "changed"}">Changed (${changedCount})</button></div>` : ""}
      <div class="wlist" id="wlist">${list()}</div>
      ${saveBar}</div>`);
    $$("[data-wf]", app).forEach(b => b.addEventListener("click", () => {
      filter = b.dataset.wf;
      try { sessionStorage.setItem("wf", filter); } catch {}
      $$("[data-wf]", app).forEach(x => x.setAttribute("aria-pressed", x === b));
      $("#wlist").innerHTML = list();
    }));
  }
  // typing, "use the original", saving (listeners on this screen's own element, so they go when it does)
  const root = $("#wscreen"), bar = $(".wsave", root);
  const pending = () => {
    const out = [];
    for (const [key, v] of drafts) {
      const w = WORDS.find(x => x.key === key);
      if (!w) continue;
      const body = !v.trim() || v.trim() === w.text.trim() ? "" : v.trim();
      if (body !== (saved[key]?.body || "")) out.push({ key, body });
    }
    return out;
  };
  const update = () => {
    const n = pending().length;
    dirty = n > 0;
    bar.hidden = !n;
    $("button", bar).textContent = n === 1 ? "Save 1 change" : `Save ${n} changes`;
  };
  root.addEventListener("input", e => {
    const item = e.target.closest(".witem");
    if (item && e.target.tagName === "TEXTAREA") { drafts.set(item.dataset.key, e.target.value); update(); }
  });
  root.addEventListener("click", e => {
    const b = e.target.closest("[data-orig]");
    if (!b) return;
    const w = WORDS.find(x => x.key === b.dataset.orig), ta = $("textarea", b.closest(".witem"));
    ta.value = w.text; drafts.set(w.key, w.text); update(); ta.focus();
  });
  bar.querySelector("button").addEventListener("click", async () => {
    const out = pending();
    if (!out.length) return;
    const btn = bar.querySelector("button");
    btn.disabled = true; btn.textContent = "Saving…";
    try {
      await db("POST", "site_text?on_conflict=key", out, "resolution=merge-duplicates,return=minimal");
      dirty = false;
      toast(out.length === 1 ? "Saved ✓ It's on the site now." : `Saved ${out.length} changes ✓ They're on the site now.`);
      showText(scope);
    } catch (err) {
      if (err instanceof SignedOut) return route();
      toast(err.message, true);
      btn.disabled = false; update();
    }
  });
}

/* ---------- recently deleted ---------- */
// Every delete keeps a copy for 90 days (public.content_history). Restore puts back the row and anything
// deleted with it, like a goal's lines.
const KIND = {
  animals: ["Animal", r => r.name], goals: ["Shelter goal", r => r.title], goal_bars: ["Line on a shelter goal", r => r.label],
  events: ["Event", r => r.title], collabs: ["Collaboration", r => r.title], partners: ["Rescue or shelter", r => r.name], sniffari_programs: ["Day-out program", r => r.program_name || r.shelter_name],
  foster_programs: ["Foster program", r => r.program_name || r.shelter_name], adventures: ["Day out", r => r.title],
  videos: ["Day-out video", r => r.title], places: ["Dog-friendly place", r => r.name], page_photos: ["Photo on a page", r => SECTIONS.photos.titleOf(r)], page_sections: ["Section on a page", r => r.heading],
  help_resources: ["Help listing", r => r.name], articles: ["Twin Squawk post", r => r.title], fanart: ["Fan art", r => r.title || `By ${r.credit}`], supporters: ["Supporter", r => r.name],
  memorials: ["Memorial", r => r.name], memorial_links: ["Grief link or book", r => r.title],
  game_situations: ["Go on Green situation", r => r.situation], match_pairs: ["Matching pair", r => r.title], game_questions: ["Game question", r => r.question], game_scenarios: ["What Would You Do? scenario", r => r.scenario], checked_by: ["Checked by credit", r => r.name], game_art: ["Game picture", r => r.photo_alt || r.kind], messages: ["Message", r => (r.name ? `From ${r.name}` : `From ${r.email}`)],
};
async function showDeleted() {
  const rows = await api.list("content_history", "select=id,at,tx,tbl,row_key,data,by_email&op=eq.delete&restored_at=is.null&order=at.desc&limit=300");
  const groups = new Map();
  for (const r of rows.filter(r => KIND[r.tbl])) { if (!groups.has(r.tx)) groups.set(r.tx, []); groups.get(r.tx).push(r); }
  const order = Object.keys(KIND), items = [...groups.values()].map(g => g.sort((a, b) => order.indexOf(a.tbl) - order.indexOf(b.tbl)));
  render(`<a class="back" href="#/">‹ Start</a><h1>Recently deleted</h1>
    <p class="lede">Anything deleted in the last 90 days. Restore puts it back just as it was.</p>
    ${items.length ? `<ul class="msgs">${items.map(([m, ...rest]) => {
      const [kind, name] = KIND[m.tbl];
      const extra = !rest.length ? "" : rest.every(x => x.tbl === "goal_bars") ? ` with its ${rest.length === 1 ? "line" : plural(rest.length, "line")}` : ` and ${plural(rest.length, "other thing")}`;
      return `<li class="msg del"><div class="mtop"><span class="chip c-topic">${h(kind)}</span><time datetime="${h(m.at)}">${h(when(m.at))}</time></div>
        <h2>${h(name(m.data) || "Untitled")}</h2>
        <p class="small">Deleted${extra}${m.by_email ? ` by ${h(m.by_email)}` : ""}</p>
        <div class="btns"><button class="btn royal sm" type="button" data-act="restore" data-id="${h(m.id)}">Restore</button>
          <button class="linkbtn" type="button" data-act="forget" data-keys="${h([m, ...rest].map(x => x.row_key).join(","))}">Remove for good</button></div></li>`;
    }).join("")}</ul>` : `<p class="allgood">Nothing deleted lately ✓</p>`}`);
}

/* ---------- visitors ---------- */
// Counts kept by the site itself (public.page_views, public.visit_sources, public.missed_pages): a page, a day and a number.
// No cookies, and nothing about who visited.
const SOURCES = { tiktok: "TikTok", facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", google: "Google", bing: "Bing", duckduckgo: "DuckDuckGo",
  x: "X (Twitter)", reddit: "Reddit", pinterest: "Pinterest", linktree: "Linktree", messenger: "Messenger", threads: "Threads", "meta-ai": "Meta AI",
  "l.meta.ai": "Meta AI", gmail: "Gmail", gemini: "Gemini", yahoo: "Yahoo", brave: "Brave Search", snapchat: "Snapchat", linkedin: "LinkedIn",
  discord: "Discord", telegram: "Telegram", whatsapp: "WhatsApp", outlook: "Outlook", bluesky: "Bluesky", nextdoor: "Nextdoor", chatgpt: "ChatGPT",
  perplexity: "Perplexity", copilot: "Copilot", texts: "Text messages", "qr-card": "QR code: shelter cards", "qr-key": "QR code: keychains",
  direct: "Direct (typed in, bookmarks, texts and other apps)" };
// visits counted under different names for the same place (like l.meta.ai before it had a name) show as one line
const srcName = k => SOURCES[k] || k;
const bySource = list => Object.entries(list.reduce((a, [k, n]) => ((a[srcName(k)] = (a[srcName(k)] || 0) + n), a), {})).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
const RANGES = [["7", "7 days"], ["30", "30 days"], ["365", "12 months"]];
const NOCOUNT = "tt-no-count";
function barList(rows, name) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return `<ul class="vlist">${rows.map(([k, n]) => `<li><span class="vname">${h(name(k))}</span><b>${n.toLocaleString("en-US")}</b><i data-w="${Math.round(n / max * 100)}"></i></li>`).join("")}</ul>`;
}
async function showVisitors(range) {
  if (!RANGES.some(r => r[0] === range)) range = "7";
  const days = Number(range), s = await db("POST", "rpc/visitor_summary", { p_days: days });
  const views = s.days.reduce((a, d) => a + d[1], 0), visits = s.sources.reduce((a, d) => a + d[1], 0);
  const by = Object.fromEntries(s.days), bars = [];
  const start = new Date(s.from + "T00:00:00"), end = new Date(today() + "T00:00:00");
  if (days <= 31) {
    for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) bars.push([d.toLocaleDateString("en-US", { month: "short", day: "numeric" }), by[d.toLocaleDateString("en-CA")] || 0]);
  } else {
    const months = {};
    for (const [d, n] of s.days) months[d.slice(0, 7)] = (months[d.slice(0, 7)] || 0) + n;
    for (const d = new Date(start.getFullYear(), start.getMonth(), 1); d <= end; d.setMonth(d.getMonth() + 1))
      bars.push([d.toLocaleDateString("en-US", { month: "short" }), months[d.toLocaleDateString("en-CA").slice(0, 7)] || 0]);
  }
  const max = Math.max(1, ...bars.map(b => b[1]));
  const pageName = p => (CFG.pages || []).find(x => x.path === p)?.title || (p === "/404" ? "Page not found" : p);
  render(`<a class="back" href="#/">‹ Start</a><h1>Visitors</h1>
    <p class="lede">How often each page is viewed and where visitors come from. No cookies, and nothing about who visited is kept.</p>
    <div class="fchips" role="group" aria-label="Show">${RANGES.map(([v, l]) => `<a href="#/visitors/${v}" aria-current="${v === range}">${h(l)}</a>`).join("")}</div>
    <div class="vstats"><p><b>${views.toLocaleString("en-US")}</b> page ${views === 1 ? "view" : "views"}</p><p><b>${visits.toLocaleString("en-US")}</b> ${visits === 1 ? "visit" : "visits"}</p></div>
    <div class="card vcard">
      <div class="vchart" role="img" aria-label="${h(`Page views per ${days <= 31 ? "day" : "month"}: ${bars.map(([l, n]) => `${l}, ${n}`).join("; ")}`)}">${bars.map(([l, n]) => `<span title="${h(l)}: ${n}" data-h="${Math.round(n / max * 100)}"></span>`).join("")}</div>
      <div class="vaxis" aria-hidden="true"><span>${h(bars[0]?.[0] || "")}</span><span>${h(bars.at(-1)?.[0] || "")}</span></div>
    </div>
    <h2 class="sub">Pages</h2>
    ${s.pages.length ? barList(s.pages, pageName) : `<p class="allgood">No views yet.</p>`}
    ${s.missed?.length ? `<h2 class="sub">Addresses that weren't found</h2>
    <p class="hint vmiss">Addresses people tried that aren't on the site, usually a link that was mistyped or cut short. If the same one keeps showing up, look for where that link was posted and fix it there.</p>
    ${barList(s.missed, p => p)}` : ""}
    <h2 class="sub">Where visits came from</h2>
    ${s.sources.length ? barList(bySource(s.sources), k => k) : `<p class="allgood">No visits yet.</p>`}
    <p class="hint vtip">The site can usually tell when a link was opened inside TikTok, Instagram, Facebook, Messenger or Snapchat. Links sent in texts, WhatsApp, Discord or email on an iPhone still show as Direct. To count a link you share, add <b>?from=</b> and a name to it, like <b>${h((CFG.siteUrl || "") + "?from=tiktok")}</b> (or ?from=instagram, ?from=flyer).</p>
    <p class="small vdev">Your own visits don't count while you're signed in. To skip this phone or computer when signed out too, see <a href="#/settings">Settings</a>.
      <button class="linkbtn" type="button" data-act="clear-counts">Start the counts fresh</button></p>`);
  // the page's security policy allows no inline styles, so sizes are set here
  $$(".vchart span", app).forEach(el => { el.style.height = Math.max(Number(el.dataset.h), 1) + "%"; });
  $$(".vlist i", app).forEach(el => { el.style.width = el.dataset.w + "%"; });
}

/* ---------- one-tap actions ---------- */
app.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b || !["checked", "adopted", "live-now", "msg-done", "msg-undo", "msg-delete", "restore", "forget", "nocount", "clear-counts", "push-on", "push-off", "push-test", "push-nag-off", "w-clear", "link-ok", "vid-done", "vid-undo", "vid-delete", "lw-ok", "lw-hold", "lw-unhold", "lw-reject", "lw-remove", "signout"].includes(b.dataset.act)) return;
  const id = b.dataset.id;
  try {
    switch (b.dataset.act) {
      case "signout": return signOut();
      case "checked": await api.save(b.dataset.t, id, { checked_on: today() }); toast("Marked as checked today ✓"); break;
      case "adopted": await api.save("animals", id, { status: "adopted", adopted_on: today() }); toast("Marked adopted 🎉"); break;
      case "live-now":
        if (!confirm(`Put “${b.dataset.name}” on the site now, instead of at its set time?`)) return;
        await api.save(b.dataset.t, id, { publish_at: null }); toast("It's on the site now ✓"); break;
      case "msg-done": await api.save("messages", id, { handled: true }); toast("Marked done ✓"); break;
      case "msg-undo": await api.save("messages", id, { handled: false }); toast("Moved back to new"); break;
      case "vid-done": await api.save("video_submissions", id, { handled: true, handled_at: new Date().toISOString() }); toast("Marked done ✓"); break;
      case "vid-undo": await api.save("video_submissions", id, { handled: false, handled_at: null }); toast("Moved back to new"); break;
      case "vid-delete":
        if (!confirm("Delete this video for good?\n\nIt can't be brought back.")) return;
        await api.drop("video_submissions", id); toast("Deleted"); break;
      case "lw-ok": await api.save("memorial_comments", id, { approved: true, approved_at: new Date().toISOString(), held: false }); toast("Approved ✓ It's on the page."); break;
      case "lw-hold": await api.save("memorial_comments", id, { held: true }); toast("On hold"); break;
      case "lw-unhold": await api.save("memorial_comments", id, { held: false }); toast("Taken off hold"); break;
      case "lw-reject":
        if (!confirm("Reject this comment?\n\nIt's deleted for good. Nothing is sent to anyone.")) return;
        await api.drop("memorial_comments", id); toast("Rejected"); break;
      case "lw-remove":
        if (!confirm("Take this comment off the page?\n\nIt's deleted for good.")) return;
        await api.drop("memorial_comments", id); toast("Taken off the page"); break;
      case "msg-delete":
        if (!confirm("Delete this message?\n\nYou can bring it back from Recently deleted for 90 days.")) return;
        await api.drop("messages", id); toast("Deleted"); break;
      case "restore": await db("POST", "rpc/restore_deleted", { p_id: Number(id) }); toast("Restored ✓"); break;
      case "forget": {
        if (!confirm("Remove this for good?\n\nIt can't be brought back after this.")) return;
        const r = await db("DELETE", `content_history?row_key=in.(${b.dataset.keys})&select=id`, undefined, "return=representation");
        if (!r?.length) throw new Error(NOT_SAVED);
        toast("Removed for good"); break;
      }
      case "push-on": b.disabled = true; await turnOnPush(); nagOff(false); toast("Notifications are on ✓"); break;
      case "push-off": await turnOffPush(); nagOff(true); toast("Notifications are off on this device"); break;
      case "push-nag-off": nagOff(true); toast("Okay, no reminder on this device. You can still turn them on in Settings."); break;
      case "push-test": {
        const sub = await currentSub();
        if (!sub) throw new Error("This device isn't signed up for notifications. Turn them on first.");
        await notifyCall({ action: "test", endpoint: sub.endpoint }, true); toast("Test sent. It should show up in a few seconds."); return;
      }
      case "w-clear":
        if (!confirm("Clear this saved wording? It isn't showing anywhere on the site.")) return;
        await db("POST", "site_text?on_conflict=key", { key: b.dataset.key, body: "" }, "resolution=merge-duplicates,return=minimal");
        toast("Cleared"); break;
      case "link-ok": { // the link check found it gone, but it works for people: don't flag it again
        const q = [["tbl", b.dataset.t], ["row_id", id], ["url", b.dataset.url]].map(([k, v]) => `${k}=eq.${encodeURIComponent(v)}`).join("&");
        const r = await db("PATCH", `link_checks?${q}&select=url`, { opens_fine: true }, "return=representation");
        if (!r?.length) throw new Error(NOT_SAVED);
        toast("Okay, that link won't be flagged again ✓"); break;
      }
      case "nocount":
        try { localStorage.getItem(NOCOUNT) === "1" ? localStorage.removeItem(NOCOUNT) : localStorage.setItem(NOCOUNT, "1"); } catch {}
        break;
      case "clear-counts":
        if (!confirm("Clear all the visitor counts and start from zero?\n\nUse this on launch day, so visits during the preview don't count.")) return;
        await db("POST", "rpc/clear_visitor_counts", {}); toast("Counts cleared"); break;
    }
    route();
  } catch (err) { b.disabled = false; if (err instanceof SignedOut) return route(); toast(err.message, true); }
});

/* ---------- start ---------- */
// The page's security policy blocks inline handlers, so photos that fail to load are removed here
// (the emoji placeholder underneath shows instead).
document.addEventListener("error", e => { if (e.target.tagName === "IMG" && e.target.closest(".thumb")) e.target.remove(); }, true);
async function signOut() {
  try { if (session) await fetch(`${API}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${session.access}` } }); } catch {}
  keep(null); editorCheck = null;
  go("#/");
}
$("#signout").addEventListener("click", signOut);
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="#"]');
  if (a && dirty && !confirm("Leave without saving your changes?")) e.preventDefault();
});
addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
addEventListener("hashchange", route);
route();
})();
