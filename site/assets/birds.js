/* The twins: two little cockatiels, colored like Bellamy and Tawarri in the channel photo (a cinnamon and a pearl), that
   fly after the pointer on every page of the site.
   - On a computer they chase the mouse or trackpad pointer. On a phone or tablet (no pointer to chase) they're a little
     smaller, perch most of the time, and fly to wherever someone taps an empty spot; a scroll or a long press doesn't
     count as a tap.
   - The real pointer never changes, and the birds are drawn on a see-through layer that clicks pass straight through.
     The one click they take is a click (or tap) on a bird itself, where nothing clickable is underneath: both birds
     fly off the top of the screen until the page is refreshed. On a computer the pointer turns into a hand there, and
     a landed bird waits while the pointer moves slowly near it, so it can be reached.
   - When the pointer rests they stay perched, and every so often fly to a new perch (the top of a card, or the bottom
     of the screen). Perched on a card, they ride along with it as the page scrolls. Over links and buttons the first
     bird chirps and hops.
   - Off for anyone whose device asks for less motion, and the footer's "Hide the animals" turns them (and the dogs on
     the cards, dogs.js) off on any device; that choice is kept in this browser (localStorage "tt-birds"), as the
     Privacy page says, and the dogs are told ("tt-animals"). Nothing is sent anywhere.
   - When a dog hops onto a card (dogs.js says so with "tt-dog"), birds perched on that card move to another perch,
     and they don't pick a card with a dog on it (data-dog-on).
   - From page to page they carry on from the same spot on the screen (kept for this tab only, in sessionStorage
     "tt-birds-spot"). After they've been shooed, the next page has them fly back in from the top instead.
   - Paused while a game or other pop-up window is open, and while the tab isn't showing.
   - In December they wear little Santa hats (by the visitor's own date; gone again in January).
   - Not on Caring for Yourself, which stays calm.
   Its words are t() phrases (keys starting js.birds.), editable on the edit page like the site's other phrases. */
(() => {
const fine = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
const opt = document.querySelector("[data-birds-opt]"), toggle = opt && opt.querySelector("button");
if ((window.SITE || {}).scope === "care-for-yourself") return;   // a calm page: no animals
const december = new Date().getMonth() === 11;
const S = window.SITE || {};
const PHRASES = { ...(S.t || {}) };
const t = (key, text) => PHRASES[key] || text;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const KEY = "tt-birds", SPOT = "tt-birds-spot";
let pref = null;
try { pref = localStorage.getItem(KEY); } catch {}
let on = pref ? pref === "on" : !reduce;

const KINDS = [
  { body: "#A29285", wing: "#87776A", tail: "#75665A", face: "#F8D43A", crest: "#F4CE38", cheek: "#EC7326", beak: "#9A938E", eye: "#191333" },                   // cinnamon
  { body: "#D3D2CB", wing: "#55585E", tail: "#5E6166", face: "#F1E6A2", crest: "#EEE197", cheek: "#F2A36C", beak: "#A9A2A0", eye: "#191333", dots: "#ECE6CC" },  // pearl
];
const SIZE = fine ? 32 : 26, CHASE = 30, CRUISE = 230, IDLE = 6000;
const INTERACTIVE = "a, button, input, select, textarea, label, summary, [role=button], [contenteditable]";

const cv = document.createElement("canvas");
cv.className = "birds"; cv.setAttribute("aria-hidden", "true");
document.body.appendChild(cv);
const ctx = cv.getContext("2d");
const toast = document.createElement("p");
toast.className = "birdtoast"; toast.setAttribute("role", "status"); toast.hidden = true;
document.body.appendChild(toast);

let W = 0, H = 0, dpr = 1, safeBottom = 0;
const probe = document.createElement("div");   // measures the phone's home-bar gap at the bottom of the screen
probe.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none";
document.body.appendChild(probe);
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; safeBottom = probe.offsetHeight || 0;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); drawn = "";
}

const now = () => performance.now();
const rand = (a, b) => a + Math.random() * (b - a);
const ptr = { x: 0, y: 0, seen: false, last: 0, touch: false, over: null, speed: 0 };
const mk = dx => ({ x: innerWidth / 2 + dx, y: innerHeight - 15, vx: 0, vy: 0, face: dx < 0 ? 1 : -1, faceS: dx < 0 ? 1 : -1, flap: 0,
  phase: Math.random() * 6, hop: 0, hopT: 1.5 + Math.random() * 3, blink: 0, blinkT: 1 + Math.random() * 4, chirp: 0, landed: true });
const birds = [mk(24), mk(-24)];
let drawn = "";

function moved(e) {
  const tm = now(), gap = tm - ptr.last;   // how fast the pointer is moving, smoothed
  ptr.speed = ptr.seen && gap > 0 && gap < 200 ? ptr.speed * 0.6 + (Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y) / gap) * 1000 * 0.4 : 0;
  ptr.x = e.clientX; ptr.y = e.clientY; ptr.seen = true; ptr.last = tm; ptr.touch = e.pointerType === "touch";
}
const tap = { x: 0, y: 0, t: 0, id: null };
addEventListener("pointermove", e => { if (e.pointerType !== "touch") moved(e); }, { passive: true });
addEventListener("pointerdown", e => { if (e.pointerType === "touch") Object.assign(tap, { x: e.clientX, y: e.clientY, t: now(), id: e.pointerId }); else moved(e); }, { passive: true });
addEventListener("pointerup", e => {
  if (e.pointerType !== "touch" || e.pointerId !== tap.id) return;
  if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 12 || now() - tap.t > 500) return;   // a scroll or a long press
  if (e.target.closest && e.target.closest(INTERACTIVE)) return;                               // a tap meant for the page
  if (on && !gone && !shoo && !popupOpen() && (within(birds[0], e.clientX, e.clientY, 0.95, SIZE) || within(birds[1], e.clientX, e.clientY, 0.95, SIZE * 0.94))) {
    shooAway(); return;                                                                        // a tap on a bird
  }
  moved(e);                                                                                    // fly to the tap
}, { passive: true });
addEventListener("pointerout", e => { if (e.pointerType !== "touch" && !e.relatedTarget) ptr.last = now() - IDLE - 1; });   // left the window: as if resting
document.addEventListener("pointerover", e => {
  const el = e.target.closest && e.target.closest("a, button, summary, label");
  if (el && el !== ptr.over) { const a = birds[0]; a.chirp = 0.7; if (a.landed) a.hop = 1; }
  ptr.over = el || null;
});

// ---------- drawing a cockatiel ----------
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (hex, amt) => { const to = amt < 0 ? 0 : 255, p = Math.abs(amt); return `rgb(${rgb(hex).map(c => Math.round(c + (to - c) * p)).join(",")})`; };
function ellipse(x, y, rx, ry, fill, stroke = true) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); if (stroke) ctx.stroke(); }
function wing(x, y, a, fill, s, k, patch, dots) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.beginPath(); ctx.ellipse(-s * 0.22 * k, 0, s * 0.32 * k, s * 0.12 * k, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill(); ctx.stroke();
  if (dots) {                                                                  // a pearl's pale spotting
    ctx.save(); ctx.beginPath(); ctx.ellipse(-s * 0.22 * k, 0, s * 0.3 * k, s * 0.105 * k, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = dots;
    for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(-s * (0.07 + i * 0.065), s * (i % 2 ? 0.045 : 0), s * 0.03, s * 0.019, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  if (patch) { ctx.beginPath(); ctx.ellipse(-s * 0.13, -s * 0.045, s * 0.13, s * 0.032, 0, 0, Math.PI * 2); ctx.fillStyle = "#F8F7F2"; ctx.fill(); }   // the white wing patch
  ctx.restore();
}
function plume(x0, y0, cx, cy, x1, y1, color, line, s) {
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.lineWidth = s * 0.11; ctx.strokeStyle = line; ctx.stroke();
  ctx.lineWidth = s * 0.06; ctx.strokeStyle = color; ctx.stroke();
}
// drawn facing right at its body's center: level in flight, upright when it perches
function drawBird(b, v, s) {
  const line = mix(v.body, -0.55), lw = Math.max(1, s * 0.045);
  const bob = b.flap * Math.sin(b.phase) * s * 0.05, hopY = -Math.sin(b.hop * Math.PI) * s * 0.3;
  const tilt = Math.max(-0.45, Math.min(0.45, b.vy / 1500)) * b.flap, posture = -0.42 * (1 - b.flap);
  const flapA = 0.35 + Math.sin(b.phase) * 0.95, wingA = 0.06 * (1 - b.flap) + flapA * b.flap;
  ctx.save();
  ctx.translate(b.x, b.y + bob + hopY);
  ctx.rotate(tilt * (b.faceS < 0 ? -1 : 1));
  ctx.scale(b.faceS, 1);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (b.flap < 0.45) {                                                         // feet, when it's standing
    ctx.globalAlpha = 1 - b.flap / 0.45; ctx.lineWidth = lw; ctx.strokeStyle = "#A8918A";
    ctx.beginPath(); ctx.moveTo(s * 0.04, s * 0.2); ctx.lineTo(s * 0.02, s * 0.42); ctx.lineTo(s * 0.11, s * 0.42);
    ctx.moveTo(s * 0.16, s * 0.18); ctx.lineTo(s * 0.15, s * 0.42); ctx.lineTo(s * 0.24, s * 0.42); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.rotate(posture);
  ctx.lineWidth = lw; ctx.strokeStyle = line;
  wing(-s * 0.02, -s * 0.09, wingA * 0.85 + 0.12, mix(v.wing, -0.12), s, 0.9, false, null);     // the far wing
  ctx.beginPath(); ctx.moveTo(-s * 0.28, -s * 0.07); ctx.lineTo(-s * 1.14, -s * 0.01); ctx.lineTo(-s * 0.3, s * 0.13); ctx.closePath();
  ctx.fillStyle = v.tail; ctx.fill(); ctx.stroke();                            // the long pointed tail
  ctx.beginPath(); ctx.moveTo(-s * 0.28, -s * 0.02); ctx.lineTo(-s * 0.9, s * 0.05); ctx.lineTo(-s * 0.3, s * 0.13); ctx.closePath();
  ctx.fillStyle = mix(v.tail, -0.12); ctx.fill();
  ellipse(0, 0, s * 0.4, s * 0.24, v.body);                                    // body
  ellipse(s * 0.1, s * 0.08, s * 0.22, s * 0.12, mix(v.body, 0.25), false);    // a paler chest
  if (!december) {                                                            // the crest (tucked under a hat in December)
    plume(s * 0.27, -s * 0.31, s * 0.1, -s * 0.52, s * 0.2, -s * 0.66, v.crest, line, s);
    plume(s * 0.31, -s * 0.33, s * 0.2, -s * 0.6, s * 0.33, -s * 0.74, v.crest, line, s);
    plume(s * 0.36, -s * 0.33, s * 0.32, -s * 0.56, s * 0.45, -s * 0.66, v.crest, line, s);
  }
  ctx.lineWidth = lw; ctx.strokeStyle = line;
  ellipse(s * 0.34, -s * 0.17, s * 0.18, s * 0.18, v.body);                    // head
  ctx.save(); ctx.beginPath(); ctx.arc(s * 0.34, -s * 0.17, s * 0.18 - lw / 2, 0, Math.PI * 2); ctx.clip();
  ellipse(s * 0.44, -s * 0.17, s * 0.15, s * 0.2, v.face, false);             // the face
  ctx.restore();
  if (december) {                                                             // a Santa hat, slouched back
    ctx.beginPath(); ctx.moveTo(s * 0.18, -s * 0.3); ctx.quadraticCurveTo(s * 0.26, -s * 0.62, s * 0.0, -s * 0.68);
    ctx.quadraticCurveTo(s * 0.34, -s * 0.56, s * 0.5, -s * 0.3); ctx.closePath();
    ctx.fillStyle = "#D9363E"; ctx.fill(); ctx.strokeStyle = "#8E1E24"; ctx.stroke();
    ctx.strokeStyle = "#B9B4AC";
    ellipse(s * 0.34, -s * 0.3, s * 0.19, s * 0.055, "#FFFFFF");               // the white band
    ellipse(s * 0.0, -s * 0.68, s * 0.065, s * 0.065, "#FFFFFF");              // the pompom
    ctx.strokeStyle = line;
  }
  if (v.cheek) ellipse(s * 0.41, -s * 0.1, s * 0.058, s * 0.052, v.cheek, false);   // the cheek patch
  ctx.beginPath(); ctx.moveTo(s * 0.49, -s * 0.21); ctx.quadraticCurveTo(s * 0.63, -s * 0.22, s * 0.6, -s * 0.09); ctx.quadraticCurveTo(s * 0.54, -s * 0.12, s * 0.49, -s * 0.11); ctx.closePath();
  ctx.fillStyle = v.beak; ctx.fill(); ctx.strokeStyle = mix(v.beak, -0.45); ctx.stroke(); ctx.strokeStyle = line;   // the hooked beak
  if (b.blink > 0) { ctx.beginPath(); ctx.moveTo(s * 0.38, -s * 0.2); ctx.lineTo(s * 0.46, -s * 0.2); ctx.strokeStyle = v.eye; ctx.stroke(); ctx.strokeStyle = line; }
  else { ctx.beginPath(); ctx.arc(s * 0.42, -s * 0.2, s * 0.042, 0, Math.PI * 2); ctx.fillStyle = v.eye; ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.432, -s * 0.213, s * 0.014, 0, Math.PI * 2); ctx.fillStyle = "#FFFFFF"; ctx.fill(); }
  wing(-s * 0.05, -s * 0.06, wingA, v.wing, s, 1, true, v.dots || null);      // the near wing
  if (b.chirp > 0) {                                                           // a little chirp
    ctx.globalAlpha = Math.min(1, b.chirp / 0.35);
    for (const r of [0.14, 0.26]) { ctx.beginPath(); ctx.arc(s * 0.62, -s * 0.16, s * r, -0.7, 0.3); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---------- moving ----------
// each bird is pulled toward its spot like a soft spring, so it eases in and never overshoots
function pull(b, tx, ty, k, dt) {
  const c = 2 * Math.sqrt(k);
  b.vx += (k * (tx - b.x) - c * b.vx) * dt; b.vy += (k * (ty - b.y) - c * b.vy) * dt;
  const sp = Math.hypot(b.vx, b.vy), max = 2600;
  if (sp > max) { b.vx *= max / sp; b.vy *= max / sp; }
  b.x += b.vx * dt; b.y += b.vy * dt;
}
function life(b, tx, ty, dt, lookAt) {
  const sp = Math.hypot(b.vx, b.vy), far = Math.hypot(tx - b.x, ty - b.y);
  const flying = sp > 28 || far > 8;
  b.flap += ((flying ? 1 : 0) - b.flap) * Math.min(1, dt * 7);
  if (b.flap < 0.001) b.flap = 0;
  b.phase += dt * (7 + Math.min(9, sp / 170)) * Math.PI * 2 * (0.35 + 0.65 * b.flap);
  b.landed = !flying && b.flap < 0.2;
  if (Math.abs(b.vx) > 40) b.face = Math.sign(b.vx);
  else if (b.landed && lookAt !== null && Math.abs(lookAt - b.x) > 4) b.face = Math.sign(lookAt - b.x);
  b.faceS += (b.face - b.faceS) * Math.min(1, dt * 10);
  if (Math.abs(b.faceS) < 0.08) b.faceS = b.face * 0.08;
  if (Math.abs(b.faceS - b.face) < 0.002) b.faceS = b.face;
  b.hopT -= dt;
  if (b.landed && b.hopT <= 0) { b.hop = 1; b.hopT = 2.5 + Math.random() * 4; if (lookAt === null && Math.random() < 0.4) b.face *= -1; }
  b.hop = Math.max(0, b.hop - dt * 3.2);
  b.blinkT -= dt; if (b.blinkT <= 0) { b.blink = 0.14; b.blinkT = 2 + Math.random() * 4; }
  b.blink = Math.max(0, b.blink - dt);
  b.chirp = Math.max(0, b.chirp - dt);
}

// while the pointer rests: they sit on a perch most of the time, and every so often fly to a new one (the top of a card,
// or the bottom of the screen), sometimes by way of a swoop
const roam = { mode: null, cx: 0, cy: 0, wx: 0, wy: 0, legs: 0, perch: null, until: 0 };
function nextSpot(s) { roam.wx = rand(s * 1.5, W - s * 1.5); roam.wy = rand(s * 1.5, H * 0.85); }
// Somewhere to perch: anything on screen that reads as a ledge, wide enough for both birds side by side. That's the top
// of a photo, a card or box (anything with a background, a border or a shadow), or a heading's first line of letters.
// Now and then, or when there's nothing else, the bottom of the screen.
const pageHeader = document.querySelector("body > header");
const headerBottom = () => { const r = pageHeader && pageHeader.getBoundingClientRect(); return r && r.bottom > 0 ? r.bottom : 0; };
// tilted (like the pinned photos on the home page), so its top edge isn't level: no good to stand on
const tilted = el => { for (let n = el, i = 0; n && i < 4 && n.tagName !== "MAIN"; n = n.parentElement, i++) { const m = getComputedStyle(n).transform.match(/^matrix\(([^)]+)\)/); if (m && Math.abs(Number(m[1].split(",")[1])) > 0.01) return true; } return false; };
const ledge = el => {
  const cs = getComputedStyle(el);
  if (cs.visibility === "hidden" || cs.position === "fixed" || cs.position === "sticky") return false;
  if (/^(inline|contents)$/.test(cs.display) || cs.backgroundClip === "text" || cs.webkitBackgroundClip === "text") return false;   // styled words, not a box
  const bg = cs.backgroundColor.match(/[\d.]+/g), alpha = !bg ? 0 : bg.length > 3 ? Number(bg[3]) : 1;
  return alpha > 0.5 || cs.backgroundImage !== "none" || parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== "none";
};
// the space where the birds would sit, just above a ledge, has to be clear: no words, buttons or pictures under them
const CONTENT = /^(P|H[1-6]|A|SPAN|LI|BUTTON|IMG|LABEL|INPUT|TEXTAREA|SELECT|STRONG|EM|B|I|SMALL|FIGCAPTION|TD|TH|DT|DD|BLOCKQUOTE|SVG|VIDEO|PICTURE|CANVAS|CODE)$/;
// (y is where their feet go; it checks at body height and at crest height)
const clearAbove = (left, right, y, s) => [0.3, 0.75].every(up => [0.15, 0.5, 0.85].every(f => { const at = document.elementFromPoint(left + (right - left) * f, y - s * up); return !at || !(CONTENT.test(at.tagName.toUpperCase()) || at.closest("a, button")); }));
function perchesNow(s) {
  const out = [], roomy = s * 5.2, top = headerBottom() + s * 1.2;
  for (const el of document.querySelectorAll("main *, footer h2, footer .brand")) {
    if (/^(SCRIPT|STYLE|BR|SOURCE|OPTION)$/.test(el.tagName) || el.closest("dialog, [hidden], [data-dog-on]")) continue;
    const r = el.getBoundingClientRect();
    if (r.top < top || r.top > H - s * 2 || r.width < roomy || r.height < s * 0.6 || r.left < -1 || r.right > W + 1 || tilted(el)) continue;
    if (/^H[1-3]$/.test(el.tagName)) {                            // a heading: stand on its first line of letters
      const range = document.createRange(); range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter(q => q.width > 2), first = rects[0];
      if (!first) continue;
      const line = rects.filter(q => Math.abs(q.top - first.top) < 3), left = Math.min(...line.map(q => q.left)), right = Math.max(...line.map(q => q.right));
      const fs = parseFloat(getComputedStyle(el).fontSize) || 16;
      const dt = first.top - r.top + Math.max(0, (first.height - fs) / 2) + fs * 0.2;
      if (right - left >= roomy && clearAbove(left + s * 1.5, right - s * 1.5, r.top + dt, s)) out.push({ el, kind: "heading", dl: left - r.left, dr: right - r.left, dt });
    } else if ((/^(IMG|VIDEO|FIGURE|PICTURE)$/.test(el.tagName) || ledge(el)) && clearAbove(r.left + s * 1.5, r.right - s * 1.5, r.top, s)) {
      out.push({ el, kind: /^(IMG|VIDEO|FIGURE|PICTURE)$/.test(el.tagName) ? "photo" : "box", dl: 0, dr: r.width, dt: 0 });
    }
  }
  return out;
}
function pickPerch(s) {
  const spots = Math.random() < 0.88 ? perchesNow(s) : [];
  const p = spots.length ? { ...spots[Math.floor(Math.random() * spots.length)], fx: Math.random() } : { el: null, kind: "bottom", fx: Math.random() };
  cv.dataset.perch = p.kind;                                      // where they last chose to go (handy when checking)
  return p;
}
function perchSpot(p, s) {
  if (p.fixed) return { x: p.x, y: p.y };
  if (p.el) {
    const r = p.el.getBoundingClientRect(), y = r.top + p.dt;
    if (!p.el.isConnected || r.width === 0 || y < headerBottom() + s || y > H - s * 2) return null;   // gone, or scrolled away
    const left = r.left + p.dl, right = r.left + p.dr;
    return { x: left + s * 2.4 + p.fx * Math.max(0, right - left - s * 4.8), y: y - s * 0.42 };
  }
  return { x: s * 2.4 + p.fx * (W - s * 4.8), y: H - safeBottom - s * 0.45 };
}
// startled by the footer cat: for a while they keep well away from it, whatever the pointer does
let fled = null;
const FLEE = 8000;
function farPerch(x, y, s) {
  for (let i = 0; i < 10; i++) { const c = pickPerch(s), sp = perchSpot(c, s); if (sp && Math.hypot(sp.x - x, sp.y - y) > 300) return c; }
  return { el: null, kind: "bottom", fx: x > W / 2 ? 0.08 : 0.92 };
}
function roamTarget(a, s, tm, dt) {
  if (!roam.mode) { roam.mode = "rest"; roam.perch = { fixed: true, x: a.x, y: a.y }; roam.until = tm + rand(6000, 12000); }
  if (roam.mode === "rest") {
    const p = roam.perch ? perchSpot(roam.perch, s) : null;
    if (p && tm < roam.until) return { x: p.x, y: p.y, perched: true };
    roam.mode = "fly"; roam.cx = a.x; roam.cy = a.y; roam.wx = a.x; roam.wy = a.y;
    roam.legs = !fled && Math.random() < 0.35 ? 1 : 0;
    if (roam.legs) { roam.perch = null; nextSpot(s); } else roam.perch = fled ? farPerch(fled.x, fled.y, s) : pickPerch(s);
  }
  let goal = { x: roam.wx, y: roam.wy };
  if (roam.legs <= 0 && roam.perch) goal = perchSpot(roam.perch, s) || goal;
  const dx = goal.x - roam.cx, dy = goal.y - roam.cy, d = Math.hypot(dx, dy) || 1, step = Math.min(d, CRUISE * (fled ? 2 : 1) * dt);
  roam.cx += (dx / d) * step; roam.cy += (dy / d) * step;
  if (d < 5) {
    if (roam.legs <= 0) { roam.mode = "rest"; roam.until = tm + rand(8000, 16000); }
    else if (--roam.legs <= 0) roam.perch = pickPerch(s);
  }
  const sway = Math.sin(tm / 1000 * 2.2) * s * 0.7 * Math.min(1, d / (s * 3));
  return { x: roam.cx + (-dy / d) * sway, y: roam.cy + (dx / d) * sway, perched: false };
}

// ---------- shooing them away (until the page is refreshed) ----------
let hold = false, holdAt = null, onBird = false, shoo = null, gone = false, swallowUntil = 0, cursorSet = false, toastTimer = 0;
const center = (bird, s) => [bird.x + bird.faceS * s * 0.12, bird.y - s * 0.12];
const within = (bird, x, y, r, s) => { const [cx, cy] = center(bird, s); return Math.hypot(x - cx, y - cy) < s * r; };
const popupOpen = () => !!document.querySelector("dialog[open]");
function setCursor(hand) { if (hand !== cursorSet) { document.documentElement.style.cursor = hand ? "pointer" : ""; cursorSet = hand; } }
function shooAway() {
  swallowUntil = now() + 800;
  const dir = Math.random() < 0.5 ? -1 : 1;
  shoo = { ax: birds[0].x + dir * W * 0.3, bx: birds[1].x + dir * W * 0.3 };
  birds[0].chirp = 0.7; hold = false; onBird = false; setCursor(false);
}
addEventListener("pointerdown", e => {   // a mouse click on a bird (the pointer is a hand there)
  if (e.pointerType === "touch" || !onBird || !on || gone || shoo || popupOpen()) return;
  if (e.target.closest && e.target.closest(INTERACTIVE)) return;   // something clickable underneath gets the click
  e.stopPropagation(); e.preventDefault(); shooAway();
}, { capture: true });
addEventListener("click", e => { if (now() < swallowUntil) { e.stopPropagation(); e.preventDefault(); swallowUntil = 0; } }, { capture: true });
function say(text) { toast.textContent = text; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 5000); }

// ---------- each frame ----------
let last = now(), running = false;
function frame(tm) {
  if (!on || gone || document.hidden) { running = false; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); drawn = ""; setCursor(false); return; }
  requestAnimationFrame(frame);
  const dt = Math.min(0.033, (tm - last) / 1000); last = tm;
  if (popupOpen()) { if (drawn) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); drawn = ""; } onBird = hold = false; setCursor(false); return; }
  if (fled && tm > fled.until) fled = null;
  const s = SIZE, idle = !!fled || !ptr.seen || tm - ptr.last > IDLE;   // (while fleeing the cat, they ignore the pointer)
  const clampX = x => Math.max(s, Math.min(W - s * 1.2, x)), ground = H - safeBottom - s * 0.45;
  const a = birds[0], b = birds[1];
  // a landed bird waits while the pointer moves slowly near it, so it can be reached
  const slow = tm - ptr.last > 120 || ptr.speed < 450;
  const near = r => within(a, ptr.x, ptr.y, r, s) || within(b, ptr.x, ptr.y, r, s * 0.94);
  const settled = bird => bird.landed || Math.hypot(bird.vx, bird.vy) < 60;
  const was = hold;
  if (shoo || idle || ptr.touch || !slow) hold = false;
  else if (hold) hold = near(1.8);
  else hold = settled(a) && settled(b) && near(1.6);
  if (hold && !was) holdAt = { ax: a.x, ay: a.y, bx: b.x, by: b.y };
  onBird = hold && near(0.75);
  setCursor(onBird);
  let tx, ty, lookA = idle ? null : ptr.x, resting = false;
  if (!idle) roam.mode = null;
  if (shoo) { tx = shoo.ax; ty = -s * 4; lookA = null; }
  else if (hold) { tx = holdAt.ax; ty = holdAt.ay; }
  else if (!idle && ptr.touch) { tx = clampX(ptr.x + s * 0.6); ty = Math.max(s, ptr.y - s * 1.5); }
  else if (!idle) { tx = clampX(ptr.x + s * 0.95); ty = Math.min(ground, ptr.y + s * 1.05); }
  else { const r = roamTarget(a, s, tm, dt); tx = r.x; ty = r.y; resting = r.perched; }
  // perched on a card, they ride along with it as the page scrolls instead of flying to keep up
  const riding = resting && roam.mode === "rest" && roam.perch && roam.perch.el;
  if (riding && a.landed && Math.hypot(tx - a.x, ty - a.y) < s * 0.8) { a.x = tx; a.y = ty; a.vx = a.vy = 0; }
  pull(a, tx, ty, shoo ? 14 : CHASE, dt);
  life(a, tx, ty, dt, lookA);
  // the second bird chases the first, and lands just behind it
  const behind = (a.faceS < 0 ? -1 : 1) * s * 2.2;
  let bx = clampX(a.x - behind), by = (a.landed || resting) ? a.y : a.y + s * 0.15;
  if (shoo) { bx = shoo.bx; by = -s * 4; } else if (hold) { bx = holdAt.bx; by = holdAt.by; }
  // already settled beside the first while it rests: it keeps its place there (and rides along with it), rather than
  // shuffling round to the other side whenever the first one turns
  if (!shoo && !hold && resting && b.landed && (b.rest || Math.hypot(b.x - a.x, b.y - a.y) < s * 3.2)) {
    if (!b.rest) b.rest = { dx: b.x - a.x, dy: b.y - a.y };
    bx = a.x + b.rest.dx; by = a.y + b.rest.dy;
  } else b.rest = null;
  if (riding && b.landed && Math.hypot(bx - b.x, by - b.y) < s * 0.8) { b.x = bx; b.y = by; b.vx = b.vy = 0; }
  pull(b, bx, by, shoo ? 11 : CHASE * 0.62, dt);
  life(b, bx, by, dt, hold ? ptr.x : a.x);
  if (shoo && a.y < -s * 2 && b.y < -s * 2) { shoo = null; gone = true; say(t("js.birds.gone", "The birds flew off. They'll be back when you refresh the page.")); }
  // draw only when something changed: sitting still, they cost next to nothing
  const sig = birds.map(x => [x.x, x.y, x.faceS * 50, x.flap * 50, x.flap ? x.phase * 8 : 0, x.hop * 30, x.blink > 0, x.chirp * 10].map(v => (typeof v === "number" ? Math.round(v) : v)).join(",")).join("|");
  if (sig === drawn) return;
  drawn = sig;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  drawBird(b, KINDS[1], s * 0.94);
  drawBird(a, KINDS[0], s);
}
function start() { if (on && !gone && !running && !document.hidden) { running = true; last = now(); requestAnimationFrame(frame); } }

// ---------- the footer's "Hide the animals" (the birds and the dogs) ----------
function label() { if (toggle) toggle.textContent = on ? t("js.animals.hide", "Hide the animals") : t("js.animals.show", "Show the animals"); }
if (opt && toggle) {
  opt.hidden = false; label();
  toggle.addEventListener("click", () => {
    on = !on;
    try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {}
    if (on && gone) { gone = false; birds.forEach(b => { b.y = -60; b.vx = b.vy = 0; }); }   // turning them back on calls them back
    label(); start();
    dispatchEvent(new CustomEvent("tt-animals", { detail: { on } }));   // the dogs on the cards follow the same switch
  });
}
resize(); addEventListener("resize", resize);

// ---------- from page to page ----------
// Leaving a page, where they are on the screen is kept for this tab (or that they were shooed). The next page puts them
// back in the same spot: on a computer that's right beside the pointer, which hasn't moved. On a touch screen, unless
// they were sitting at the bottom, they're soon off to a perch on the new page. After a shoo, they fly back in from the
// top to a perch instead.
addEventListener("pagehide", () => {
  try {
    if (!on) return;
    const ground = H - safeBottom - SIZE * 0.45;
    sessionStorage.setItem(SPOT, JSON.stringify(gone || shoo ? { away: true }
      : { birds: birds.map(b => ({ fx: b.x / W, fy: b.y / H, face: b.face < 0 ? -1 : 1 })), ground: Math.abs(birds[0].y - ground) < 6 }));
  } catch {}
});
let back = null;
try { back = JSON.parse(sessionStorage.getItem(SPOT) || "null"); } catch {}
if (back && back.away) {
  birds.forEach((b, i) => { b.x = W / 2 + (i ? -SIZE * 1.5 : SIZE * 1.5); b.y = -SIZE * 2; });
  Object.assign(roam, { mode: "fly", cx: birds[0].x, cy: birds[0].y, wx: birds[0].x, wy: birds[0].y, legs: 0, perch: pickPerch(SIZE) });
} else if (back && Array.isArray(back.birds)) {
  back.birds.forEach((r, i) => {
    const b = birds[i];
    if (!b || !(r.fx >= 0 && r.fx <= 1 && r.fy >= 0 && r.fy <= 1.2)) return;
    b.x = Math.max(SIZE, Math.min(W - SIZE, r.fx * W)); b.y = Math.max(SIZE, Math.min(H - safeBottom - SIZE * 0.45, r.fy * H));
    b.face = b.faceS = r.face;
  });
  if (!fine && !back.ground) Object.assign(roam, { mode: "rest", perch: { fixed: true, x: birds[0].x, y: birds[0].y }, until: now() + rand(800, 1600) });
}

// The footer cat (critters.js) can see where the birds are, and startle them: when it swats, they chirp and fly off
// fast to a perch well away from it, and stay away for a few seconds even if the pointer is still beside the cat.
window.ttBirds = {
  where: () => (on && !gone && !shoo && !document.hidden ? birds.map(b => ({ x: b.x, y: b.y })) : []),
  scare(x, y) {
    if (!on || gone || shoo) return;
    for (const b of birds) { b.chirp = 0.7; b.vy -= 420; b.vx += (b.x < x ? -1 : 1) * 300; }
    hold = false; fled = { x, y, until: now() + FLEE };
    const a = birds[0], away = a.x < x ? -1 : 1;
    Object.assign(roam, { mode: "fly", cx: a.x, cy: a.y, legs: 0, perch: farPerch(x, y, SIZE),
      wx: Math.max(SIZE * 1.5, Math.min(W - SIZE * 1.5, a.x + away * 320)), wy: Math.max(SIZE * 2, a.y - 240) });   // (up and away, if the perch goes)
  },
};
// a dog has hopped onto a card: birds perched on that card move to another perch
addEventListener("tt-dog", e => {
  const card = e.detail && e.detail.card, el = roam.mode === "rest" && roam.perch && roam.perch.el;
  if (card && el && (el === card || card.contains(el) || el.contains(card))) roam.until = 0;
});
document.addEventListener("visibilitychange", start);
start();
})();
