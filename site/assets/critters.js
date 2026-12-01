/* The footer cat and December snow.
   - A cat sleeps curled up on top of the footer, breathing slowly, with the odd "z" floating up. When you scroll down to
     the footer it wakes: sits up, yawns, flicks its tail and blinks, then curls back up to sleep. It wakes again the next
     time you come back down. Its coat is picked at random each page. If the birds come too close, it springs up, turns
     to them and swats a few times; they fly off and keep away for a while (birds.js, window.ttBirds), and it curls back up.
     It needs a few seconds before it'll swat again.
   - In December (by the visitor's own date): gentle snow falls over the top of the home page, with a little grove of
     snowy pines standing in the clear space at the bottom of it (only where they won't cover any words, pictures or
     links, so usually not on a phone); the cat naps curled up in an open gift box under a decorated Christmas tree,
     with a glowing star and twinkling lights, and wears a Santa hat when it sits up; a string of colored lights twinkles along the bottom of
     the menu bar (with the animals, so "Hide the animals" takes them down too); and the shelter goal bars get candy
     cane stripes (html.tt-december, in site.css).
   - Drawn on a see-through layer that clicks pass through. They follow the birds' switch ("Hide the animals",
     localStorage "tt-birds", and "tt-animals" when it changes), are off for anyone whose device asks for less motion,
     pause while a pop-up window is open, and aren't on Caring for Yourself, which stays calm. */
(() => {
const S = window.SITE || {};
if (S.scope === "care-for-yourself") return;
const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
let on = !reduce;
try { const v = localStorage.getItem("tt-birds"); if (v) on = v === "on"; } catch {}
const footer = document.querySelector("body > footer");
const december = new Date().getMonth() === 11;
const snowy = december && S.scope === "home";
if (december) document.documentElement.classList.add("tt-december");   // candy cane goal bars (site.css)
const hero = snowy ? document.querySelector("main .hero") || document.querySelector("main > *") : null;
if (!footer && !snowy) return;

const cv = document.createElement("canvas");
cv.className = "critters"; cv.setAttribute("aria-hidden", "true");
document.body.appendChild(cv);
const ctx = cv.getContext("2d");
let W = 0, H = 0, dpr = 1;
function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
resize();
const now = () => performance.now();
const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (hex, amt) => { const to = amt < 0 ? 0 : 255, p = Math.abs(amt); return "#" + rgb(hex).map(c => Math.round(c + (to - c) * p).toString(16).padStart(2, "0")).join(""); };
const popupOpen = () => !!document.querySelector("dialog[open]");

// ---------- the cat ----------
const COATS = [
  { c: "#9A9DA3", stripe: "#6E7278" }, { c: "#D98A3D", stripe: "#B0652A" }, { c: "#2F2C33" }, { c: "#8C7A68", stripe: "#5E4E40" },
  { c: "#F3EFE7", patch: "#D98A3D" }, { c: "#2F2C33", bib: "#F3EFE7" },
];
const coat = pick(COATS), line = mix(coat.c, coat.c === "#2F2C33" ? -0.6 : -0.55);
const cat = { t0: null, ready: true, blink: 0, blinkT: 2, zT: 1, zs: [], bat0: null, cool: 0, face: -1, swatted: false };
function shape(path, fill) { ctx.beginPath(); path(); ctx.fillStyle = fill; ctx.fill(); ctx.stroke(); }
const oval = (x, y, rx, ry, fill, rot = 0) => shape(() => ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2), fill);
const tri = (a, b, c, fill) => shape(() => { ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.closePath(); }, fill);
function band(x0, y0, cx, cy, x1, y1, w, fill) {   // a thick curved stroke with an outline, for tails and legs
  for (const [col, ww] of [[line, w + ctx.lineWidth * 2], [fill, w]]) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.strokeStyle = col; ctx.lineWidth = ww; ctx.lineCap = "round"; ctx.stroke(); }
  ctx.strokeStyle = line; ctx.lineWidth = lw;
}
let lw = 1;
// curled up asleep, facing right (it's turned to face the page)
function curled(c, breathe) {
  oval(0, -c * 0.42, c * 1.0, c * 0.42 * breathe, coat.c);
  if (coat.stripe) { ctx.strokeStyle = coat.stripe; ctx.lineWidth = c * 0.07; for (const x of [-0.5, -0.15, 0.2]) { ctx.beginPath(); ctx.arc(x * c, -c * 0.2, c * 0.3, -2.3, -1.2); ctx.stroke(); } ctx.strokeStyle = line; ctx.lineWidth = lw; }
  if (coat.patch) { ctx.save(); ctx.beginPath(); ctx.ellipse(0, -c * 0.42, c * 1.0, c * 0.42 * breathe, 0, 0, Math.PI * 2); ctx.clip(); oval(-c * 0.35, -c * 0.62, c * 0.42, c * 0.3, coat.patch); ctx.restore(); }
  tri([c * 0.5, -c * 0.62], [c * 0.56, -c * 0.98], [c * 0.76, -c * 0.72], coat.patch || coat.c);   // ears
  tri([c * 0.82, -c * 0.72], [c * 0.98, -c * 0.98], [c * 1.04, -c * 0.6], coat.c);
  oval(c * 0.74, -c * 0.44, c * 0.34, c * 0.31, coat.c);                                            // head, tucked
  if (coat.bib) oval(c * 0.86, -c * 0.3, c * 0.16, c * 0.12, coat.bib);
  ctx.beginPath(); ctx.arc(c * 0.86, -c * 0.5, c * 0.07, 0.2, Math.PI - 0.2); ctx.stroke();          // a closed eye
  band(-c * 0.85, -c * 0.16, -c * 0.1, c * 0.1, c * 0.62, -c * 0.12, c * 0.18, coat.stripe || coat.c);  // tail wrapped round the front
}
// sitting up, facing right: yawn 0..1, swish -1..1
function sitting(c, yawn, swish, blink, swipe) {
  band(-c * 0.3, -c * 0.12, -c * 1.0, -c * 0.05, -c * 1.0 - swish * c * 0.1, -c * 0.55 - swish * c * 0.25, c * 0.16, coat.stripe || coat.c);   // tail
  oval(-c * 0.08, -c * 0.34, c * 0.5, c * 0.34, coat.c);                                           // haunch
  oval(c * 0.2, -c * 0.74, c * 0.34, c * 0.56, coat.c);                                            // chest
  if (coat.bib) oval(c * 0.32, -c * 0.7, c * 0.16, c * 0.34, coat.bib);
  if (coat.stripe) { ctx.strokeStyle = coat.stripe; ctx.lineWidth = c * 0.07; for (const a of [-2.4, -1.9]) { ctx.beginPath(); ctx.arc(-c * 0.08, -c * 0.34, c * 0.36, a, a + 0.5); ctx.stroke(); } ctx.strokeStyle = line; ctx.lineWidth = lw; }
  band(c * 0.16, -c * 0.5, c * 0.16, -c * 0.25, c * 0.16, -c * 0.03, c * 0.13, coat.c);          // front legs
  if (swipe === null) band(c * 0.34, -c * 0.5, c * 0.34, -c * 0.25, c * 0.36, -c * 0.03, c * 0.13, coat.c);
  else {                                                                                            // one paw up, swatting
    const sx = c * 0.4, sy = -c * 0.8, a = -0.5 - swipe * 0.8, len = c * 0.85, ex = sx + Math.cos(a) * len, ey = sy + Math.sin(a) * len;
    band(sx, sy, (sx + ex) / 2, (sy + ey) / 2 - c * 0.06, ex, ey, c * 0.13, coat.c);
    oval(ex, ey, c * 0.11, c * 0.1, coat.c);
  }
  tri([c * 0.06, -c * 1.46], [c * 0.1, -c * 1.86], [c * 0.32, -c * 1.6], coat.patch || coat.c);     // ears
  tri([c * 0.36, -c * 1.62], [c * 0.58, -c * 1.9], [c * 0.62, -c * 1.46], coat.c);
  oval(c * 0.32, -c * 1.3, c * 0.36, c * 0.33, coat.c);                                            // head
  if (coat.patch) { ctx.save(); ctx.beginPath(); ctx.ellipse(c * 0.32, -c * 1.3, c * 0.36, c * 0.33, 0, 0, Math.PI * 2); ctx.clip(); oval(c * 0.12, -c * 1.48, c * 0.26, c * 0.2, coat.patch); ctx.restore(); }
  const eyeY = -c * 1.36;
  if (blink > 0 || yawn > 0.3) { ctx.beginPath(); ctx.moveTo(c * 0.44, eyeY); ctx.lineTo(c * 0.56, eyeY); ctx.stroke(); }
  else { ctx.fillStyle = "#1A1A1A"; ctx.beginPath(); ctx.ellipse(c * 0.5, eyeY, c * 0.05, c * 0.07, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = "#E58A9A"; ctx.beginPath(); ctx.moveTo(c * 0.64, -c * 1.27); ctx.lineTo(c * 0.7, -c * 1.27); ctx.lineTo(c * 0.67, -c * 1.23); ctx.closePath(); ctx.fill();   // nose
  if (yawn > 0.05) oval(c * 0.6, -c * 1.13, c * 0.07, c * 0.1 * yawn, "#7A2F3E");                  // a big yawn
  ctx.strokeStyle = mix(coat.c === "#2F2C33" ? "#BBBBBB" : "#444444", 0); ctx.lineWidth = Math.max(0.6, lw * 0.6);
  for (const dy of [-0.02, 0.04]) { ctx.beginPath(); ctx.moveTo(c * 0.66, -c * 1.2 + dy * c); ctx.lineTo(c * 0.98, -c * 1.24 + dy * c * 2); ctx.stroke(); }   // whiskers
  ctx.strokeStyle = line; ctx.lineWidth = lw;
}
// December: an open gift box to nap in, and a Santa hat when it sits up
const BOX = pick([{ box: "#D7383E", ribbon: "#F2C14E" }, { box: "#2E8B57", ribbon: "#F4F1EA" }, { box: "#3466C2", ribbon: "#F2C14E" }]);
function boxBack(c) {                                   // the inside of the box, behind the cat
  ctx.beginPath(); ctx.moveTo(-c * 1.08, -c * 0.3); ctx.lineTo(-c * 0.94, -c * 0.44); ctx.lineTo(c * 1.14, -c * 0.44); ctx.lineTo(c * 1.04, -c * 0.3); ctx.closePath();
  ctx.fillStyle = mix(BOX.box, -0.35); ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke();
}
function boxFront(c) {                                  // the front of the box, with its ribbon and bow
  ctx.fillStyle = BOX.box; ctx.fillRect(-c * 1.08, -c * 0.3, c * 2.12, c * 0.3);
  ctx.fillStyle = BOX.ribbon; ctx.fillRect(-c * 0.1, -c * 0.3, c * 0.2, c * 0.3);
  ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.strokeRect(-c * 1.08, -c * 0.3, c * 2.12, c * 0.3);
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * c * 0.17, -c * 0.36, c * 0.17, c * 0.1, sx * 0.45, 0, Math.PI * 2); ctx.fillStyle = BOX.ribbon; ctx.fill(); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(0, -c * 0.32, c * 0.07, 0, Math.PI * 2); ctx.fillStyle = BOX.ribbon; ctx.fill(); ctx.stroke();
}
function catHat(c) {                                    // on the sitting cat's head, slouched back
  ctx.beginPath(); ctx.moveTo(c * 0.0, -c * 1.5); ctx.quadraticCurveTo(c * 0.1, -c * 2.0, -c * 0.32, -c * 2.08);
  ctx.quadraticCurveTo(c * 0.35, -c * 1.95, c * 0.64, -c * 1.56); ctx.closePath();
  ctx.fillStyle = "#D9363E"; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = "#8E1E24"; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(c * 0.0, -c * 1.5); ctx.lineTo(c * 0.64, -c * 1.56); ctx.lineCap = "round";
  ctx.strokeStyle = "#B9B4AC"; ctx.lineWidth = c * 0.16 + lw * 2; ctx.stroke(); ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = c * 0.16; ctx.stroke();
  ctx.beginPath(); ctx.arc(-c * 0.32, -c * 2.08, c * 0.11, 0, Math.PI * 2); ctx.fillStyle = "#FFFFFF"; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = "#B9B4AC"; ctx.stroke();
  ctx.strokeStyle = line; ctx.lineWidth = lw;
}
const ORN = ["#E5484D", "#F2C14E", "#4C8DF0", "#B48CF5", "#F4F1EA"];
const BALLS = [[-0.6, -0.45], [0.55, -0.5], [-0.1, -0.85], [0.32, -1.05], [-0.45, -1.2], [0.4, -1.38], [-0.05, -1.62], [-0.25, -1.95], [0.22, -2.08], [0, -2.42]];
const GARLAND = [[-0.82, -0.52, 0, -0.3, 0.78, -0.72], [-0.62, -1.28, 0, -1.08, 0.58, -1.45], [-0.42, -2.0, 0, -1.84, 0.4, -2.12]];
function treeAt(c, tm) {                                // a decorated Christmas tree, its base on y = 0
  const green = "#2F7A4E", dark = "#1D4D31", t = tm / 1000;
  ctx.fillStyle = "#7A5233"; ctx.fillRect(-c * 0.16, -c * 0.36, c * 0.32, c * 0.36); ctx.lineWidth = lw; ctx.strokeStyle = "#4E3420"; ctx.strokeRect(-c * 0.16, -c * 0.36, c * 0.32, c * 0.36);   // trunk
  for (const [base, hw, top] of [[-0.3, 1.05, -1.45], [-1.0, 0.85, -2.15], [-1.7, 0.62, -2.85]]) {     // three tiers
    ctx.beginPath(); ctx.moveTo(-hw * c, base * c); ctx.quadraticCurveTo(0, (base + 0.18) * c, hw * c, base * c); ctx.lineTo(0, top * c); ctx.closePath();
    ctx.fillStyle = green; ctx.fill(); ctx.strokeStyle = dark; ctx.stroke();
  }
  ctx.lineCap = "round";
  GARLAND.forEach(([x0, y0, cx, cy, x1, y1], g) => {                                                    // gold garland, with little lights on it
    ctx.beginPath(); ctx.moveTo(x0 * c, y0 * c); ctx.quadraticCurveTo(cx * c, cy * c, x1 * c, y1 * c); ctx.strokeStyle = "#E9B949"; ctx.lineWidth = c * 0.06; ctx.stroke();
    for (let i = 1; i < 6; i++) {
      const u = i / 6, iu = 1 - u, x = iu * iu * x0 + 2 * iu * u * cx + u * u * x1, y = iu * iu * y0 + 2 * iu * u * cy + u * u * y1;
      ctx.globalAlpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3 + i * 1.7 + g * 2.3));
      ctx.beginPath(); ctx.arc(x * c, y * c - c * 0.05, c * 0.055, 0, Math.PI * 2); ctx.fillStyle = ORN[(i + g) % 4]; ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
  BALLS.forEach(([x, y], i) => {                                                                        // ornaments
    ctx.beginPath(); ctx.arc(x * c, y * c, c * 0.11, 0, Math.PI * 2); ctx.fillStyle = ORN[i % ORN.length]; ctx.fill();
    ctx.lineWidth = lw * 0.8; ctx.strokeStyle = mix(ORN[i % ORN.length], -0.45); ctx.stroke();
    ctx.beginPath(); ctx.arc(x * c - c * 0.035, y * c - c * 0.04, c * 0.03, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.fill();
  });
  ctx.globalAlpha = 0.22 + 0.12 * Math.sin(t * 2); ctx.beginPath(); ctx.arc(0, -c * 2.92, c * 0.42, 0, Math.PI * 2); ctx.fillStyle = "#F7D774"; ctx.fill(); ctx.globalAlpha = 1;   // the star's glow
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = (i % 2 ? 0.11 : 0.25) * c; ctx.lineTo(Math.cos(a) * rr, -c * 2.92 + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fillStyle = "#F2C14E"; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = "#A87A12"; ctx.stroke();               // and the star
  ctx.fillStyle = "#3466C2"; ctx.fillRect(-c * 1.12, -c * 0.4, c * 0.42, c * 0.4); ctx.fillStyle = "#F4F1EA"; ctx.fillRect(-c * 0.95, -c * 0.4, c * 0.08, c * 0.4);   // a present under it
  ctx.lineWidth = lw; ctx.strokeStyle = "#1E3F7A"; ctx.strokeRect(-c * 1.12, -c * 0.4, c * 0.42, c * 0.4);
  ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.lineCap = "butt";
}
function drawCat(tm, dt) {
  const r = footer.getBoundingClientRect();
  if (r.top > H + 10) { cat.ready = true; cat.t0 = null; return false; }   // out of sight: it'll wake next time you come down
  if (r.top < -80) return true;
  if (cat.ready && r.top < H * 0.88) { cat.ready = false; cat.t0 = tm; }
  const c = W < 600 ? 19 : 24, e = cat.t0 === null ? -1 : (tm - cat.t0) / 1000;
  let w = 0, yawn = 0, swish = 0;
  if (e >= 0 && e < 5.4) {
    w = e < 0.5 ? e / 0.5 : e > 4.9 ? 1 - (e - 4.9) / 0.5 : 1;
    if (e > 0.6 && e < 1.7) yawn = Math.sin((e - 0.6) / 1.1 * Math.PI);
    if (e > 1.7) swish = Math.sin(e * 5);
  } else if (e >= 5.4) { cat.t0 = null; cat.face = -1; }
  cat.blinkT -= dt; if (cat.blinkT <= 0) { cat.blink = 0.14; cat.blinkT = rand(1.5, 3.5); } cat.blink = Math.max(0, cat.blink - dt);
  const X = r.right - Math.min(150, W * 0.2), Y = r.top;
  if (december) {                                        // the tree, just along from the cat
    lw = Math.max(1, c * 0.06);
    ctx.save(); ctx.translate(X - c * 2.55, Y); ctx.lineJoin = "round"; treeAt(c, tm); ctx.restore();
    cv.dataset.tree = "1";
  }
  // birds too close: it springs up, turns to them and swats; they fly off, and after a moment it settles back down
  const head = { x: X, y: Y - c * 0.9 };
  const dist = b => Math.hypot(b.x - head.x, b.y - head.y);
  const near = (window.ttBirds && on ? window.ttBirds.where() : []).filter(b => dist(b) < c * 3.2).sort((a, b) => dist(a) - dist(b));
  if (near.length && cat.bat0 === null && tm > cat.cool) { cat.bat0 = tm; cat.swatted = false; cat.zs.length = 0; }
  let swipe = null;
  if (cat.bat0 !== null) {
    const b = (tm - cat.bat0) / 1000;
    w = Math.max(w, Math.min(1, b / 0.15)); yawn = 0; swish = Math.sin(tm / 1000 * 12);
    if (!cat.swatted && near.length) cat.face = near[0].x > X ? 1 : -1;                      // keeps turning to the closest bird until it swats
    if (b > 0.15 && b < 1.35) {
      swipe = Math.sin((b - 0.15) * 15);
      if (!cat.swatted && b > 0.3) { cat.swatted = true; if (window.ttBirds) window.ttBirds.scare(head.x, head.y); }
    }
    if (b >= 1.6) { cat.bat0 = null; cat.cool = tm + 4000; cat.t0 = tm - 3400; cat.ready = false; }   // watches a moment, then curls up
  }
  cv.dataset.cat = cat.bat0 !== null ? "batting" : w > 0 ? "awake" : "asleep";   // what it's doing (handy when checking)
  if (december) cv.dataset.box = "1";
  lw = Math.max(1, c * 0.06);
  ctx.save(); ctx.translate(X, Y); ctx.scale(cat.face, 1); ctx.lineJoin = "round"; ctx.strokeStyle = line; ctx.lineWidth = lw;
  if (december) boxBack(c);
  if (w < 1) { ctx.globalAlpha = 1 - w; curled(c, 1 + Math.sin(tm / 1000 * 2.2) * 0.04); }
  if (w > 0) { ctx.globalAlpha = w; sitting(c, yawn, swish, cat.blink, swipe); if (december) catHat(c); }
  ctx.globalAlpha = 1; ctx.strokeStyle = line;
  if (december) boxFront(c);
  ctx.restore();
  // sleepy z's, drifting up from its head
  if (w === 0) { cat.zT -= dt; if (cat.zT <= 0) { cat.zT = 1.8; cat.zs.push({ x: X - c * 0.8, y: Y - c * 0.9, born: tm }); } }
  ctx.font = `700 ${Math.round(c * 0.5)}px Fredoka, Nunito, sans-serif`;
  for (let i = cat.zs.length - 1; i >= 0; i--) {
    const z = cat.zs[i], age = (tm - z.born) / 1000;
    if (age > 2.2) { cat.zs.splice(i, 1); continue; }
    ctx.globalAlpha = 0.7 * (1 - age / 2.2); ctx.fillStyle = "#60429C";
    ctx.fillText("z", z.x - age * c * 0.5, z.y - age * c * 0.9);
  }
  ctx.globalAlpha = 1;
  return true;
}

// ---------- December snow on the home page ----------
const flake = anywhere => ({ x: rand(0, W), y: anywhere ? rand(0, H) : -6, r: rand(1.2, 2.8), vy: rand(16, 38), ph: rand(0, 6), sway: rand(8, 22) });
const flakes = snowy ? Array.from({ length: W < 600 ? 24 : 42 }, () => flake(true)) : [];
// a little grove of snowy pines in the clear space at the bottom of the top section: never over words, pictures or
// links, so it works out where those are (now and then, as the page fills in) and stands the pines to the right of them
let pines = [], placedAt = -1e9;
function placePines(tm) {
  placedAt = tm; pines = [];
  if (!hero) return;
  const hr = hero.getBoundingClientRect(), tall = W < 600 ? 46 : 66, band = hr.bottom - tall - 10;
  let left = hr.left;
  const walker = document.createTreeWalker(hero, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n; (n = walker.nextNode());) {
    if (!n.textContent.trim()) continue;
    range.selectNodeContents(n);
    for (const q of range.getClientRects()) if (q.width && q.bottom > band) left = Math.max(left, q.right);
  }
  for (const el of hero.querySelectorAll("a, button, img, picture, video, li, figure")) { const q = el.getBoundingClientRect(); if (q.width && q.bottom > band) left = Math.max(left, q.right); }
  const right = hr.right - 14, start = left + 30;
  if (right - start < tall * 1.1) return;                 // no clear room: no pines
  const sizes = [1, 0.72, 0.88, 0.62, 0.8];
  for (let i = 0, x = right - tall * 0.42; i < sizes.length && x - tall * 0.42 * sizes[i] > start; i++) { pines.push({ dx: x - hr.left, s: tall * sizes[i] }); x -= tall * (0.5 + 0.3 * sizes[i]); }
  cv.dataset.pines = pines.length;                       // (handy when checking)
}
function pine(s) {                                       // a snowy pine, its base on y = 0
  ctx.lineJoin = "round"; ctx.lineWidth = 1.2;
  ctx.fillStyle = "#6B4A30"; ctx.fillRect(-s * 0.05, -s * 0.14, s * 0.1, s * 0.14);
  for (let k = 0; k < 3; k++) {
    const base = -s * (0.12 + k * 0.25), hw = s * (0.36 - k * 0.09), top = base - s * 0.42;
    ctx.beginPath(); ctx.moveTo(-hw, base); ctx.lineTo(0, top); ctx.lineTo(hw, base); ctx.closePath();
    ctx.fillStyle = k % 2 ? "#36805A" : "#2C6B48"; ctx.fill(); ctx.strokeStyle = "#1C4A31"; ctx.stroke();
    ctx.fillStyle = "#FFFFFF"; ctx.strokeStyle = "#C5D2E0";                                  // snow along the bottom of each tier
    for (const f of [-0.75, -0.25, 0.25, 0.75]) { ctx.beginPath(); ctx.ellipse(f * hw, base - s * 0.015, s * 0.07, s * 0.035, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  ctx.beginPath(); ctx.moveTo(-s * 0.07, -s * 0.89); ctx.lineTo(0, -s * 1.04); ctx.lineTo(s * 0.07, -s * 0.89); ctx.closePath(); ctx.fillStyle = "#FFFFFF"; ctx.fill();   // a snowy tip
}
function drawPines(tm) {
  if (tm - placedAt > 1500) placePines(tm);
  if (!pines.length) return;
  const hr = hero.getBoundingClientRect();
  if (hr.bottom < 0 || hr.bottom > H + 80) return;
  const xs = pines.map(q => hr.left + q.dx), big = Math.max(...pines.map(q => q.s));
  ctx.beginPath(); ctx.ellipse((Math.min(...xs) + Math.max(...xs)) / 2, hr.bottom - 2, (Math.max(...xs) - Math.min(...xs)) / 2 + big * 0.5, big * 0.09, 0, Math.PI, 0);   // a drift of snow
  ctx.fillStyle = "#FFFFFF"; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = "#C5D2E0"; ctx.stroke();
  for (const q of [...pines].sort((a, b) => a.s - b.s)) { ctx.save(); ctx.translate(hr.left + q.dx, hr.bottom - 3); pine(q.s); ctx.restore(); }
}
function drawSnow(tm, dt) {
  const bottom = hero ? hero.getBoundingClientRect().bottom : H;
  if (bottom <= 0) return false;
  drawPines(tm);
  ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.strokeStyle = "rgba(96,66,156,.28)"; ctx.lineWidth = 1;
  for (const f of flakes) {
    f.y += f.vy * dt;
    if (f.y > Math.min(bottom, H) + 6) Object.assign(f, flake(false));
    const x = f.x + Math.sin(tm / 1000 * 0.8 + f.ph) * f.sway;
    ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  return true;
}

// ---------- December: colored lights along the bottom of the menu bar (they twinkle in site.css) ----------
const menuBar = document.querySelector("body > header");
let lights = null;
function hangLights() {
  if (!december || !menuBar || !on) { if (lights) { lights.remove(); lights = null; } return; }
  if (!lights) { lights = document.createElement("div"); lights.className = "xlights"; lights.setAttribute("aria-hidden", "true"); menuBar.appendChild(lights); }
  const n = Math.ceil(menuBar.clientWidth / 34) + 1;
  if (lights.childElementCount !== n) lights.innerHTML = Array.from({ length: n }, (_, i) => `<span class="b${i % 5}" style="left:${i * 34 + 17}px;animation-delay:${-(Math.random() * 3).toFixed(2)}s"></span>`).join("");
}
hangLights();

// ---------- each frame (only while the footer or the snow is in sight) ----------
let last = now(), running = false;
function frame(tm) {
  const dt = Math.min(0.05, (tm - last) / 1000); last = tm;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  let busy = false;
  if (on && !document.hidden && !popupOpen()) {
    if (snowy && drawSnow(tm, dt)) busy = true;
    if (footer && drawCat(tm, dt)) busy = true;
  }
  if (busy) requestAnimationFrame(frame); else { running = false; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); }
}
function kick() { if (!running && on && !document.hidden) { running = true; last = now(); requestAnimationFrame(frame); } }
addEventListener("scroll", kick, { passive: true });
addEventListener("resize", () => { resize(); hangLights(); placedAt = -1e9; kick(); });
document.addEventListener("visibilitychange", kick);
document.addEventListener("close", kick, true);   // a pop-up closing
addEventListener("tt-animals", e => { on = !!(e.detail && e.detail.on); hangLights(); kick(); });
kick();
})();
