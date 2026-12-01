/* The dogs on the cards: when the mouse rests on a dog's card for a moment (an animal on Happy Tales or the home page
   whose species is dog, a shelter on Rescues, a day out on Rescues on Sniffari), a little dog hops up onto the card,
   trots along the top, sits and wags. Move off the card and it trots away. Every dog is new: size, legs, body, snout,
   ears, tail, coat and markings are mixed at random each time.
   - On a phone or tablet (no hovering), a dog hops onto a dog card as it scrolls into view, one dog at a time and not
     too often, sits a few seconds, then trots off.
   - Drawn on a see-through layer that clicks pass through: the card stays fully clickable. Gone while a pop-up window
     (an animal's journey, a day out) is open.
   - They share the birds' switch: "Hide the animals" in the footer (localStorage "tt-birds", kept by birds.js, which
     says when it changes), and they're off for anyone whose device asks for less motion.
   - A card with a dog on it is marked data-dog-on, so the birds don't perch there, and the birds are told
     ("tt-dog"), so any perched on that card move aside.
   - Walking, a dog leaves tiny paw prints along the top of the card, which fade away.
   - The shelter goal bars: as one comes into view it fills up from empty, with a little dog running along at the
     end of it, which then sits and wags at its spot before fading. With the animals hidden, the bars are just full.
   - Fetch: a click or tap on an empty spot (not a link, button, form box or photo, not on words, and not while a menu,
     a pop-up or the on-page editing is open) throws a red ball. It bounces down to the bottom of the screen, and a dog
     (a new one each time) runs in from the nearer side, picks it up, wags, and trots back off with it. One ball at a
     time: clicks while a dog is out fetching do nothing.
   - December (by the visitor's own date): every dog dresses up, in a Santa hat, a reindeer-antler headband or a red
     scarf (the goal-bar dogs always wear the hat), and fetch throws a wrapped present instead of the ball.
   - Not on Caring for Yourself, which stays calm. */
(() => {
if ((window.SITE || {}).scope === "care-for-yourself") return;
const SEL = '.pet[data-species="dog"], .rescue, .advcard';
const fine = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
let on = !reduce;
try { const v = localStorage.getItem("tt-birds"); if (v) on = v === "on"; } catch {}

const cv = document.createElement("canvas");
cv.className = "dogs"; cv.setAttribute("aria-hidden", "true");
document.body.appendChild(cv);
const ctx = cv.getContext("2d");
let W = 0, H = 0, dpr = 1, safeBottom = 0;
const probe = document.createElement("div");   // measures the phone's home-bar gap at the bottom of the screen
probe.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none";
document.body.appendChild(probe);
function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; safeBottom = probe.offsetHeight || 0; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
resize(); addEventListener("resize", resize);
const now = () => performance.now();
const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (hex, amt) => { const to = amt < 0 ? 0 : 255, p = Math.abs(amt); return "#" + rgb(hex).map(c => Math.round(c + (to - c) * p).toString(16).padStart(2, "0")).join(""); };
const popupOpen = () => !!document.querySelector("dialog[open]");
const december = new Date().getMonth() === 11;

// ---------- a new dog, mixed at random ----------
const COATS = [
  { name: "black", c: "#2F2C33", points: true }, { name: "chocolate", c: "#6A4630", points: true }, { name: "ginger", c: "#C2702F" },
  { name: "golden", c: "#DDA85C" }, { name: "cream", c: "#EBDDBF" }, { name: "white", c: "#F4F1EA" }, { name: "gray", c: "#8C929C", points: true },
  { name: "fawn", c: "#C9A174" }, { name: "brown", c: "#8A5A36" },
];
const WHITE = "#F7F4EE", TAN = "#C98A4B";
function newDog() {
  const coat = pick(COATS), light = ["cream", "white", "golden", "fawn"].includes(coat.name);
  const legs = pick(["short", "mid", "mid", "mid", "long"]);
  const g = {
    size: pick([0.8, 1, 1, 1.2]), legs,
    leg: { short: 0.26, mid: 0.46, long: 0.64 }[legs],
    len: legs === "short" && Math.random() < 0.5 ? rand(1.45, 1.75) : rand(0.95, 1.3),
    chunk: rand(0.48, 0.62), head: rand(0.32, 0.39),
    snout: pick([0.08, 0.2, 0.2, 0.32]),
    ears: pick(["flop", "flop", "up", "half"]), tail: pick(["curl", "straight", "straight", "plume", "stub"]),
    coat: coat.c, coatName: coat.name,
    marks: coat.name === "white" ? pick(["none", "patches", "patches"]) : light ? pick(["none", "chest", "saddle", "patches", "socks"]) : coat.points ? pick(["none", "chest", "socks", "points", "points", "patches"]) : pick(["none", "chest", "socks", "patches"]),
    fluffy: Math.random() < 0.3,
    dress: december ? pick(["hat", "hat", "antlers", "scarf"]) : null,   // dressed up for December
  };
  if (g.fluffy && g.tail !== "curl") g.tail = "plume";
  g.ear = mix(g.coat, -0.2); g.line = mix(g.coat, g.coatName === "black" ? -0.5 : -0.55);
  g.muzzle = g.marks === "points" ? TAN : g.marks === "chest" ? WHITE : g.coatName === "black" ? "#3B3840" : mix(g.coat, 0.15);
  g.patch = light ? mix("#5A3A24", 0) : WHITE;
  g.spots = Array.from({ length: 3 }, () => ({ t: rand(0.15, 0.85), dy: rand(-0.3, 0.2), r: rand(0.22, 0.36) }));
  return g;
}

// ---------- drawing a dog: side on, facing right, feet on y = 0 ----------
function capsule(p, q, r) {
  const a = Math.atan2(q.y - p.y, q.x - p.x);
  ctx.beginPath(); ctx.arc(q.x, q.y, r, a - Math.PI / 2, a + Math.PI / 2); ctx.arc(p.x, p.y, r, a + Math.PI / 2, a + Math.PI * 1.5); ctx.closePath();
}
function fillLine(fill, line, lw) { ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke(); }
function limb(x0, y0, x1, y1, w, color, line, lw) {
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = line; ctx.lineWidth = w + lw * 2; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}
function ellipse(x, y, rx, ry, rot, fill, line, lw) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); if (line) fillLine(fill, line, lw); else { ctx.fillStyle = fill; ctx.fill(); } }
// ---------- December outfits ----------
function santaHat(hc, hr, lw) {                          // slouched back over the top of the head
  const b1 = { x: hc.x - hr * 0.62, y: hc.y - hr * 0.6 }, b2 = { x: hc.x + hr * 0.5, y: hc.y - hr * 0.82 }, tip = { x: hc.x - hr * 1.0, y: hc.y - hr * 1.75 };
  ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.quadraticCurveTo(hc.x - hr * 0.25, hc.y - hr * 1.55, tip.x, tip.y);
  ctx.quadraticCurveTo(hc.x + hr * 0.2, hc.y - hr * 1.45, b2.x, b2.y); ctx.closePath(); fillLine("#D9363E", "#8E1E24", lw);
  ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.lineCap = "round";
  ctx.strokeStyle = "#B9B4AC"; ctx.lineWidth = hr * 0.3 + lw * 2; ctx.stroke(); ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = hr * 0.3; ctx.stroke();   // the white band
  ellipse(tip.x, tip.y, hr * 0.2, hr * 0.2, 0, "#FFFFFF", "#B9B4AC", lw);                                                              // the pompom
}
function antlers(hc, hr, lw) {                           // a plush antler headband
  ctx.beginPath(); ctx.arc(hc.x, hc.y, hr * 0.97, -2.55, -0.75); ctx.lineCap = "round"; ctx.strokeStyle = "#3A2E2A"; ctx.lineWidth = hr * 0.14; ctx.stroke();
  for (const [ax, ay, k] of [[-0.42, -0.86, 0.9], [0.18, -0.95, 1]]) {
    const x0 = hc.x + ax * hr, y0 = hc.y + ay * hr, s = hr * k;
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? "#9A6B43" : "#4E3422"; ctx.lineWidth = s * 0.2 + (pass ? 0 : lw * 2);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x0 - s * 0.25, y0 - s * 0.45, x0 - s * 0.1, y0 - s * 0.85); ctx.stroke();       // the beam
      ctx.lineWidth = s * 0.15 + (pass ? 0 : lw * 2);
      ctx.beginPath(); ctx.moveTo(x0 - s * 0.16, y0 - s * 0.42); ctx.lineTo(x0 + s * 0.18, y0 - s * 0.6); ctx.stroke();                         // a tine
      ctx.beginPath(); ctx.moveTo(x0 - s * 0.2, y0 - s * 0.62); ctx.lineTo(x0 - s * 0.45, y0 - s * 0.8); ctx.stroke();                          // and another
    }
  }
}
function scarf(d, sh, nk, B, u, line, lw) {              // a red scarf with white stripes, its end flapping as it trots
  const c = { x: sh.x + (nk.x - sh.x) * 0.45, y: sh.y + (nk.y - sh.y) * 0.45 }, l = Math.hypot(nk.x - sh.x, nk.y - sh.y) || 1;
  const px = -(nk.y - sh.y) / l, py = (nk.x - sh.x) / l, a = { x: c.x + px * B * 0.48, y: c.y + py * B * 0.48 }, b = { x: c.x - px * B * 0.48, y: c.y - py * B * 0.48 };
  const back = a.x < b.x ? a : b, flap = Math.sin(d.ph * 1.3) * u * 0.06 * d.moving;
  const end = { x: back.x - u * 0.42, y: back.y + u * 0.24 + flap };
  for (let pass = 0; pass < 2; pass++) {
    ctx.lineCap = "round"; ctx.strokeStyle = pass ? "#D7383E" : line;
    ctx.lineWidth = u * 0.13 + (pass ? 0 : lw * 2);
    ctx.beginPath(); ctx.moveTo(back.x, back.y); ctx.quadraticCurveTo(back.x - u * 0.2, back.y + u * 0.02 - flap, end.x, end.y); ctx.stroke();   // the end
    ctx.lineWidth = u * 0.17 + (pass ? 0 : lw * 2);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();                                                                      // round the neck
  }
  ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = u * 0.045;
  for (const t of [0.3, 0.7]) { const m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; ctx.beginPath(); ctx.moveTo(m.x - (nk.x - sh.x) / l * u * 0.07, m.y - (nk.y - sh.y) / l * u * 0.07); ctx.lineTo(m.x + (nk.x - sh.x) / l * u * 0.07, m.y + (nk.y - sh.y) / l * u * 0.07); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(end.x + u * 0.03, end.y - u * 0.06); ctx.lineTo(end.x + u * 0.08, end.y + u * 0.05); ctx.stroke();
}
function drawDog(d, X, Y, tm) {
  const g = d.g, u = d.u, lw = Math.max(1.1, u * 0.05);
  const L = g.len * u, B = g.chunk * u, leg = g.leg * u, hr = g.head * u, sn = g.snout * u, s = d.sit, mv = d.moving;
  const lerp = (a, b) => a + (b - a) * s;
  const bob = mv * Math.abs(Math.sin(d.ph)) * u * 0.04;
  const hip = { x: lerp(-L * 0.4, -L * 0.2), y: lerp(-leg - B * 0.5, -B * 0.55) - bob };
  const sh = { x: lerp(L * 0.4, L * 0.22), y: lerp(-leg - B * 0.5, -leg * 0.95 - B * 0.5) - bob - (g.legs === "short" ? s * u * 0.1 : 0) };
  const dir = { x: sh.x - hip.x, y: sh.y - hip.y }, dl = Math.hypot(dir.x, dir.y) || 1; dir.x /= dl; dir.y /= dl;
  const line = g.line, far = mix(g.coat, -0.2), legW = Math.max(u * 0.13, B * 0.34);
  ctx.save();
  ctx.translate(X, Y + d.hopY); ctx.scale(d.faceS, 1); ctx.globalAlpha = d.alpha; ctx.lineJoin = "round";

  // the tail, behind everything
  const glad = d.mode === "sit" || d.wag, happy = glad ? 1 : 0.45, wag = Math.sin(tm / 1000 * (glad ? 15 : 7)) * (glad ? 0.55 : 0.25);
  const tb = { x: hip.x - dir.x * B * 0.42, y: hip.y - dir.y * B * 0.42 };
  let back = Math.atan2(-dir.y, -dir.x); if (back < 0) back += Math.PI * 2;   // pointing backward along the body
  const a = lerp(back + 0.95, Math.PI + 0.25) + wag * happy;                  // up and back standing; along the card sitting
  const tv = { x: Math.cos(a), y: Math.sin(a) };
  if (g.tail === "straight") limb(tb.x, tb.y, tb.x + tv.x * u * 0.5, tb.y + tv.y * u * 0.5, u * 0.09, g.coat, line, lw);
  else if (g.tail === "plume") { ellipse(tb.x + tv.x * u * 0.3, tb.y + tv.y * u * 0.3, u * 0.34, u * 0.13, a, g.coat, line, lw); ellipse(tb.x + tv.x * u * 0.42, tb.y + tv.y * u * 0.42, u * 0.16, u * 0.08, a, mix(g.coat, 0.12)); }
  else if (g.tail === "curl") { const c = { x: tb.x + tv.x * u * 0.16, y: tb.y + tv.y * u * 0.16 }; ctx.beginPath(); ctx.arc(c.x, c.y, u * 0.15, a + Math.PI, a + Math.PI + 4.6); ctx.lineCap = "round"; ctx.strokeStyle = line; ctx.lineWidth = u * 0.1 + lw * 2; ctx.stroke(); ctx.strokeStyle = g.coat; ctx.lineWidth = u * 0.1; ctx.stroke(); }
  else ellipse(tb.x + tv.x * u * 0.07, tb.y + tv.y * u * 0.07, u * 0.12, u * 0.07, a, g.coat, line, lw);

  // legs: a walk swings them in pairs; sitting, the back legs fold under
  const paw = (x, y, w, col) => ellipse(x + w * 0.3, y - w * 0.3, w * 0.72, w * 0.42, 0, col, line, lw * 0.8);
  const lowerCol = g.marks === "socks" ? WHITE : g.marks === "points" ? TAN : null;
  function walkLeg(jx, jy, off, col) {
    const sw = Math.sin(d.ph + off) * 0.5 * mv, len = -jy, lift = Math.max(0, -Math.cos(d.ph + off)) * u * 0.06 * mv;
    const ex = jx + Math.sin(sw) * len, ey = jy + Math.cos(sw) * len - lift;
    limb(jx, jy, ex, ey, legW, col, line, lw);
    if (lowerCol) { const k = 0.62; limb(jx + (ex - jx) * k, jy + (ey - jy) * k, ex, ey, legW, lowerCol, line, 0.001); }
    paw(ex, ey, legW, lowerCol || col);
  }
  function sitBack(col) {
    ellipse(hip.x + B * 0.05, hip.y + B * 0.08, B * 0.56, B * 0.5, -0.3, col, line, lw);
    paw(hip.x + B * 0.55, -legW * 0.2, legW, lowerCol || col);
  }
  const frontX = sh.x - B * 0.12, backX = hip.x + B * 0.12;
  ctx.save(); ctx.translate(u * 0.06, -u * 0.01);
  walkLeg(frontX, sh.y + B * 0.2, Math.PI, far);
  if (s < 0.5) walkLeg(backX, hip.y + B * 0.2, 0, far);
  ctx.restore();

  // body, with its markings
  capsule(hip, sh, B / 2); fillLine(g.coat, line, lw);
  ctx.save(); capsule(hip, sh, B / 2); ctx.clip();
  if (g.marks === "chest" || g.marks === "points") ellipse(sh.x + B * 0.15, sh.y + B * 0.28, B * 0.42, B * 0.36, 0, g.marks === "chest" ? WHITE : TAN);
  if (g.marks === "patches") for (const p of g.spots) ellipse(hip.x + (sh.x - hip.x) * p.t, hip.y + (sh.y - hip.y) * p.t + p.dy * B, p.r * B * 1.3, p.r * B, 0, g.patch);
  if (g.marks === "saddle") ellipse((hip.x + sh.x) / 2 - dir.y * B * 0.4, (hip.y + sh.y) / 2 + dir.x * -B * 0.4, L * 0.38, B * 0.45, Math.atan2(dir.y, dir.x), mix("#3A2A1E", 0));
  ctx.restore();
  if (g.fluffy) ellipse(sh.x + B * 0.22, sh.y + B * 0.1, B * 0.4, B * 0.48, 0.2, g.marks === "chest" ? WHITE : mix(g.coat, 0.1), line, lw);

  // near legs
  walkLeg(frontX, sh.y + B * 0.2, 0, g.coat);
  if (s < 0.5) walkLeg(backX, hip.y + B * 0.2, Math.PI, g.coat); else sitBack(g.coat);

  // neck and head (a little tilt now and then while sitting)
  const hc = { x: sh.x + B * 0.18 + hr * 0.3, y: sh.y - B * 0.28 - hr * 0.62 - s * u * 0.03 };
  capsule(sh, { x: hc.x - hr * 0.3, y: hc.y + hr * 0.2 }, B * 0.42); fillLine(g.coat, line, lw);
  if (g.dress === "scarf") scarf(d, sh, { x: hc.x - hr * 0.3, y: hc.y + hr * 0.2 }, B, u, line, lw);
  ctx.save(); ctx.translate(hc.x, hc.y); ctx.rotate(d.tilt); ctx.translate(-hc.x, -hc.y);
  if (g.ears === "up" || g.ears === "half") {
    ctx.beginPath(); ctx.moveTo(hc.x - hr * 0.55, hc.y - hr * 0.4); ctx.lineTo(hc.x - hr * 0.22, hc.y - hr * (g.ears === "up" ? 1.45 : 1.15)); ctx.lineTo(hc.x + hr * 0.15, hc.y - hr * 0.7); ctx.closePath(); fillLine(g.ear, line, lw);
  }
  ellipse(hc.x, hc.y, hr, hr * 0.95, 0, g.coat, line, lw);
  const sx = hc.x + hr * 0.72 + sn * 0.45, sy = hc.y + hr * 0.3, srx = hr * 0.32 + sn * 0.5, sry = hr * 0.36;
  ellipse(sx, sy, srx, sry, 0, g.muzzle, line, lw);
  if (d.tongue > 0) ellipse(sx + srx * 0.15, sy + sry * 0.95, hr * 0.12, hr * 0.17 * d.tongue, 0, "#E8768F", mix("#E8768F", -0.4), lw * 0.7);
  ellipse(sx + srx * 0.72, sy - sry * 0.55, hr * 0.15, hr * 0.11, 0, "#232026");   // nose
  if (g.marks === "points") ellipse(hc.x + hr * 0.33, hc.y - hr * 0.4, hr * 0.09, hr * 0.07, 0, TAN);
  if (g.marks === "patches" && g.coatName === "white") ellipse(hc.x - hr * 0.1, hc.y - hr * 0.15, hr * 0.5, hr * 0.55, 0, g.patch);
  if (d.blink > 0) { ctx.beginPath(); ctx.moveTo(hc.x + hr * 0.26, hc.y - hr * 0.12); ctx.lineTo(hc.x + hr * 0.5, hc.y - hr * 0.12); ctx.lineWidth = lw; ctx.strokeStyle = "#1A1A1A"; ctx.stroke(); }
  else { ellipse(hc.x + hr * 0.38, hc.y - hr * 0.12, hr * 0.12, hr * 0.13, 0, "#1A1A1A"); ellipse(hc.x + hr * 0.41, hc.y - hr * 0.16, hr * 0.04, hr * 0.04, 0, "#FFFFFF"); }
  if (g.ears === "flop") ellipse(hc.x - hr * 0.18, hc.y + hr * 0.12, hr * 0.3, hr * 0.62, 0.32, g.ear, line, lw);
  if (g.ears === "half") { ctx.beginPath(); ctx.moveTo(hc.x - hr * 0.33, hc.y - hr * 0.98); ctx.lineTo(hc.x - hr * 0.22, hc.y - hr * 1.15); ctx.lineTo(hc.x + hr * 0.2, hc.y - hr * 0.86); ctx.closePath(); fillLine(mix(g.ear, -0.12), line, lw * 0.8); }
  if (g.dress === "hat") santaHat(hc, hr, lw);
  if (g.dress === "antlers") antlers(hc, hr, lw);
  ctx.restore();
  ctx.restore();
  // where its mouth is on the screen (a fetched ball goes there)
  const px = sx + srx * 0.5 - hc.x, py = sy + sry * 0.8 - hc.y, cs = Math.cos(d.tilt), sn2 = Math.sin(d.tilt);
  const mx = hc.x + px * cs - py * sn2, my = hc.y + px * sn2 + py * cs;
  d.mouth = { x: X + d.faceS * mx, y: Y + d.hopY + my };
  if (d.mode === "run") d.reach = mx;
}

// ---------- each card's dog ----------
const dogs = new Map();   // card -> dog
let lastSpawn = -1e9;
function spawn(card, autoLeave) {
  if (!on || dogs.has(card) || popupOpen() || !card.isConnected) return;
  const r = card.getBoundingClientRect(), g = newDog();
  if (r.width < 60 || r.top < 40) return;                    // too narrow for any dog, or its top is under the header
  const u = Math.min((fine ? 26 : 22) * g.size, r.width / 4.2);   // a narrow card gets a smaller dog
  const fromLeft = Math.random() < 0.5;
  dogs.set(card, { g, u, x: fromLeft ? u * 0.9 : r.width - u * 0.9, tx: r.width * rand(0.35, 0.65), faceS: fromLeft ? 1 : -1, face: fromLeft ? 1 : -1,
    mode: "hop", p: 0, sit: 0, ph: 0, moving: 0, hopY: 0, alpha: 0, tilt: 0, tiltT: rand(1, 3), blink: 0, blinkT: rand(1, 3), tongue: 0, tongueT: rand(0.5, 2.5),
    leaveAt: autoLeave ? now() + 5500 : 0 });
  lastSpawn = now();
  if (g.dress) cv.dataset.dress = g.dress;   // what it's wearing (handy when checking)
  card.setAttribute("data-dog-on", "");
  dispatchEvent(new CustomEvent("tt-dog", { detail: { card } }));
  kick();
}
function gone(card) { dogs.delete(card); card.removeAttribute("data-dog-on"); }
function clearAll() { for (const card of [...dogs.keys()]) gone(card); prints.length = 0; ball = null; fetcher = null; }
function stay(card) { const d = dogs.get(card); if (!d) return false; d.leaveAt = 0; if (d.mode === "leave" || d.mode === "walkoff") { d.mode = "walk"; d.tx = d.x; } return true; }

// a mouse resting on a dog card (the cards come and go as lists load, so this watches the whole page)
let hovered = null, timer = 0;
function enter(card) { clearTimeout(timer); if (stay(card)) return; timer = setTimeout(() => { if (hovered === card) spawn(card, false); }, 450); }
function leave(card) { clearTimeout(timer); const d = dogs.get(card); if (d) d.leaveAt = now() + 600; }
document.addEventListener("pointerover", e => {
  if (e.pointerType === "touch") return;
  const card = e.target.closest ? e.target.closest(SEL) : null;
  if (card === hovered) return;
  if (hovered) leave(hovered);
  hovered = card;
  if (card) enter(card);
});
document.addEventListener("pointerout", e => { if (!e.relatedTarget && hovered) { leave(hovered); hovered = null; } });
// phones: a dog card coming into view, one dog at a time, at most one every 8 seconds
if (!fine && "IntersectionObserver" in window) {
  const io = new IntersectionObserver(list => {
    for (const en of list) if (en.isIntersecting && en.intersectionRatio >= 0.6 && !dogs.size && now() - lastSpawn > 8000) { spawn(en.target, true); break; }
  }, { threshold: [0.6] });
  const watch = root => { if (root.matches && root.matches(SEL)) io.observe(root); if (root.querySelectorAll) root.querySelectorAll(SEL).forEach(c => io.observe(c)); };
  watch(document);
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && watch(n)))).observe(document.body, { childList: true, subtree: true });
}
addEventListener("tt-animals", e => { on = !!(e.detail && e.detail.on); if (!on) { clearAll(); fullBars(); } else watchBars(document); });

// ---------- paw prints ----------
const prints = [];   // { card, x, side, born, u }
function drawPrints(tm) {
  for (let i = prints.length - 1; i >= 0; i--) {
    const p = prints[i], age = tm - p.born;
    if (age > 1800 || !p.card.isConnected) { prints.splice(i, 1); continue; }
    const r = p.card.getBoundingClientRect(), x = r.left + p.x, y = r.top + p.u * 0.28 + p.side * p.u * 0.1, k = p.u * 0.05;
    ctx.globalAlpha = 0.42 * (1 - age / 1800); ctx.fillStyle = "#5B4380";
    ctx.beginPath(); ctx.ellipse(x, y, k * 1.3, k * 1.05, 0, 0, Math.PI * 2); ctx.fill();          // the pad
    for (const [dx, dy] of [[-1.25, -1.3], [0, -1.75], [1.25, -1.3]]) { ctx.beginPath(); ctx.arc(x + dx * k * p.dir, y + dy * k, k * 0.5, 0, Math.PI * 2); ctx.fill(); }   // toes
  }
  ctx.globalAlpha = 1;
}

// ---------- the shelter goal bars ----------
const FILL = ".goal .track .fill";
const bars = new Map();   // fill -> { target, state: "waiting" | "running", t0, dur, d }
let barIO = null;
function fullBars() { for (const [fill, b] of bars) fill.style.width = b.target + "%"; bars.clear(); }
function watchBars(root) {
  if (!on || !("IntersectionObserver" in window)) return;
  barIO = barIO || new IntersectionObserver(list => { for (const en of list) if (en.isIntersecting && en.intersectionRatio >= 0.6) { barIO.unobserve(en.target); runBar(en.target); } }, { threshold: [0.6] });
  const found = [];
  if (root.matches && root.matches(FILL)) found.push(root);
  if (root.querySelectorAll) found.push(...root.querySelectorAll(FILL));
  for (const fill of found) {
    const target = parseFloat(fill.style.width) || 0;
    if (bars.has(fill) || target < 4) continue;                     // too little to run along
    bars.set(fill, { target, state: "waiting" });
    fill.style.width = "0%";                                         // it fills up once it's seen
    barIO.observe(fill.parentElement);
  }
}
function runBar(track) {
  const fill = track.querySelector(".fill"), b = fill && bars.get(fill);
  if (!b || b.state !== "waiting") return;
  if (!on || popupOpen()) { fill.style.width = b.target + "%"; bars.delete(fill); return; }
  const g = newDog();
  if (december) g.dress = "hat";
  Object.assign(b, { state: "running", t0: now(), dur: 900 + b.target * 14,
    d: { g, u: Math.max(11, Math.min(15, track.getBoundingClientRect().height * 0.85)), x: 0, faceS: 1, face: 1, mode: "walk", p: 0, sit: 0, ph: 0, moving: 1, hopY: 0, alpha: 1, tilt: 0, tiltT: 9, blink: 0, blinkT: rand(1, 3), tongue: 0, tongueT: 9 } });
  kick();
}
function stepBars(dt, tm) {
  for (const [fill, b] of bars) {
    if (b.state !== "running") continue;
    if (!fill.isConnected) { bars.delete(fill); continue; }
    const p = Math.min(1, (tm - b.t0) / b.dur), eased = 1 - Math.pow(1 - p, 2.2), d = b.d;
    fill.style.width = (b.target * eased).toFixed(2) + "%";
    const r = fill.parentElement.getBoundingClientRect(), x = r.left + r.width * (b.target * eased) / 100;
    if (p < 1) { d.ph += dt * 13; d.moving = 1; d.mode = "walk"; }
    else {                                                           // at the end: sits, wags, then fades
      b.doneAt = b.doneAt || tm; d.mode = "sit"; d.moving = Math.max(0, d.moving - dt * 6); d.sit = Math.min(1, d.sit + dt * 3);
      d.blinkT -= dt; if (d.blinkT <= 0) { d.blink = 0.13; d.blinkT = rand(2, 4); } d.blink = Math.max(0, d.blink - dt);
      if (tm - b.doneAt > 2200) d.alpha = Math.max(0, 1 - (tm - b.doneAt - 2200) / 500);
      if (d.alpha <= 0) { fill.style.width = b.target + "%"; bars.delete(fill); continue; }
    }
    if (r.bottom > -60 && r.top < H + 60) drawDog(d, Math.max(r.left + d.u * 0.6, x - d.u * 0.5), r.top, tm);
  }
}
const runningBars = () => [...bars.values()].some(b => b.state === "running");
watchBars(document);
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && watchBars(n)))).observe(document.body, { childList: true, subtree: true });

// ---------- fetch ----------
const R = fine ? 7 : 6, GRAV = 1500;
const GIFTS = [{ box: "#D7383E", ribbon: "#F2C14E" }, { box: "#2E8B57", ribbon: "#F4F1EA" }, { box: "#3466C2", ribbon: "#F2C14E" }, { box: "#7A4FB0", ribbon: "#F4F1EA" }];
let ball = null, fetcher = null;
const groundY = () => H - safeBottom;   // the bottom edge of the screen
// only empty space throws: not anything clickable, not a photo, and not on words (people click those to select them)
const NOT_EMPTY = 'a, button, input, select, textarea, label, summary, details, video, audio, iframe, img, svg, picture, canvas, dialog, [role="button"], [role="link"], [role="switch"], [tabindex]:not([tabindex="-1"]), [contenteditable], .editfabs';
function overWords(x, y) {
  let node = null, off = 0;
  if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); if (c) { node = c.offsetNode; off = c.offset; } }
  else if (document.caretRangeFromPoint) { const c = document.caretRangeFromPoint(x, y); if (c) { node = c.startContainer; off = c.startOffset; } }
  if (!node || node.nodeType !== 3) return false;
  const range = document.createRange();
  for (const i of [off - 1, off]) {
    if (i < 0 || i >= node.length) continue;
    range.setStart(node, i); range.setEnd(node, i + 1);
    for (const q of range.getClientRects()) if (x >= q.left - 3 && x <= q.right + 3 && y >= q.top - 2 && y <= q.bottom + 2) return true;
  }
  return false;
}
function emptySpot(e) {
  const t = e.target;
  if (!(t instanceof Element) || t.closest(NOT_EMPTY) || getComputedStyle(t).cursor === "pointer") return false;   // (anything else made clickable)
  if (document.querySelector("#menu.open, #editmenu:not([hidden])")) return false;          // that click is closing a menu
  if (document.body.classList.contains("penmode") || document.body.classList.contains("ppmode")) return false;   // editing on the page
  const sel = getSelection(); if (sel && !sel.isCollapsed) return false;                   // selecting words
  return !overWords(e.clientX, e.clientY);
}
document.addEventListener("click", e => {   // (before the page's own click handlers, so an open menu is still open)
  if (!on || ball || fetcher || e.button !== 0 || e.detail > 1 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || popupOpen() || document.hidden) return;
  if (emptySpot(e)) throwBall(e.clientX, e.clientY);
}, true);
function throwBall(x, y) {
  const toward = x < W * 0.25 ? 1 : x > W * 0.75 ? -1 : Math.random() < 0.5 ? -1 : 1;
  ball = { x, y: Math.min(y, groundY() - R), vx: toward * rand(170, 320), vy: -rand(260, 460), rot: 0, state: "air", gift: december ? pick(GIFTS) : null };
  cv.dataset.toy = ball.gift ? "present" : "ball";   // (handy when checking)
  if (ball.y >= groundY() - R - 2) callFetcher();
  kick();
}
function callFetcher() {                       // the ball's down: a dog runs in from the nearer side
  if (fetcher) return;
  const g = newDog(), u = (fine ? 26 : 22) * g.size, fromLeft = ball.x < W / 2;
  fetcher = { g, u, x: fromLeft ? -u * 1.8 : W + u * 1.8, face: fromLeft ? 1 : -1, faceS: fromLeft ? 1 : -1, mode: "run", p: 0, sit: 0, ph: 0, moving: 1, hopY: 0, alpha: 1,
    tilt: 0, blink: 0, blinkT: rand(1, 3), tongue: 1, wag: false };
}
function stepBall(dt) {
  const b = ball, gr = groundY() - R;
  if (b.state === "air") {                     // flies, falls and bounces
    b.vy += GRAV * dt; b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.y >= gr) { b.y = gr; callFetcher(); if (b.vy > 140) { b.vy = -b.vy * (b.gift ? 0.35 : 0.5); b.vx *= 0.85; } else { b.vy = 0; b.state = "roll"; } }
  } else if (b.state === "roll") {             // then rolls (or a present slides) to a stop along the bottom
    b.y = gr; const f = (b.gift ? 520 : 240) * dt; b.vx = Math.abs(b.vx) <= f ? 0 : b.vx - Math.sign(b.vx) * f; b.x += b.vx * dt;
    if (!b.vx) b.state = "rest";
  } else if (b.state === "rest") b.y = gr;
  if (b.state === "air" || b.state === "roll") {
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx) * 0.6; }
    if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx) * 0.6; }
    if (!b.gift || b.state === "air") b.rot += b.vx * dt / R;   // a ball rolls; a present tumbles in the air
  }
  if (b.gift && b.state !== "air") { const sq = Math.round(b.rot / (Math.PI / 2)) * Math.PI / 2; b.rot += (sq - b.rot) * Math.min(1, dt * 14); }   // and lands flat
}
function stepFetcher(dt) {
  const d = fetcher, k = { short: 0, mid: 1, long: 2 }[d.g.legs], run = d.u * [6, 7.5, 9][k], trot = d.u * [3.4, 4, 4.6][k];
  d.blinkT -= dt; if (d.blinkT <= 0) { d.blink = 0.13; d.blinkT = rand(2, 4.5); } d.blink = Math.max(0, d.blink - dt);
  const walk = (dx, speed) => { const st = Math.min(Math.abs(dx), speed * dt); d.x += Math.sign(dx) * st; d.ph += st / (d.u * 0.32); d.moving = st > 0.05 ? Math.min(1, d.moving + dt * 8) : Math.max(0, d.moving - dt * 8); };
  if (d.mode === "run") {                      // runs to the ball, following it while it still rolls
    const reach = d.reach || d.u * 1.1;
    if (Math.sign(ball.x - d.x) !== d.face && Math.abs(ball.x - d.x) > d.u * 0.6) d.face = -d.face;   // it rolled past
    const dx = ball.x - d.face * reach - d.x;
    walk(dx, Math.abs(dx) < d.u * 2 ? trot : run);
    const still = ball.state === "rest" || (ball.state === "roll" && Math.abs(ball.vx) < 40);
    if (Math.abs(dx) < 2 && still) { d.mode = "grab"; d.p = 0; ball.state = "lift"; ball.from = { x: ball.x, y: ball.y }; }
  } else if (d.mode === "grab") {              // head down, picks it up, head up
    d.p += dt; d.moving = Math.max(0, d.moving - dt * 8); d.tongue = Math.max(0, d.tongue - dt * 8);
    d.tilt = d.p < 0.28 ? 0.7 * d.p / 0.28 : d.p < 0.42 ? 0.7 : 0.7 - 0.85 * Math.min(1, (d.p - 0.42) / 0.3);
    if (d.p > 0.75) { d.mode = "proud"; d.p = 0; d.wag = true; }
  } else if (d.mode === "proud") {             // a happy wag
    d.p += dt;
    if (d.p > 0.7) { d.face = d.x < W / 2 ? -1 : 1; d.mode = "off"; }
  } else if (d.mode === "off") {               // and trots off with it, the nearer way
    walk(d.face * d.u * 10, trot);
    if (d.x < -d.u * 3 || d.x > W + d.u * 3) { fetcher = null; ball = null; return; }
  }
  d.faceS += (d.face - d.faceS) * Math.min(1, dt * 12); if (Math.abs(d.faceS) < 0.1) d.faceS = d.face * 0.1;
}
function drawBall(x, y, r, rot) {
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = "#E0393E"; ctx.fill();
  ctx.save(); ctx.clip(); ctx.rotate(rot); ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = r * 0.2; ctx.lineCap = "butt";   // the seam, turning as it rolls
  ctx.beginPath(); ctx.arc(-r * 1.2, 0, r * 0.85, -0.95, 0.95); ctx.stroke();
  ctx.beginPath(); ctx.arc(r * 1.2, 0, r * 0.85, Math.PI - 0.95, Math.PI + 0.95); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.lineWidth = Math.max(1, r * 0.17); ctx.strokeStyle = "#8E1E24"; ctx.stroke();
  ctx.beginPath(); ctx.arc(-r * 0.36, -r * 0.4, r * 0.22, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.fill();   // shine
  ctx.restore();
}
function drawGift(x, y, r, rot, g) {            // a little wrapped present with a bow on top
  const s = r * 1.1, lw = Math.max(1, r * 0.16), rib = mix(g.ribbon, -0.45);
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.lineWidth = lw;
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * s * 0.42, -s * 1.12, s * 0.42, s * 0.26, sx * 0.5, 0, Math.PI * 2); ctx.fillStyle = g.ribbon; ctx.fill(); ctx.strokeStyle = rib; ctx.stroke(); }
  ctx.fillStyle = g.box; ctx.fillRect(-s, -s, 2 * s, 2 * s);
  ctx.fillStyle = g.ribbon; ctx.fillRect(-s * 0.2, -s, s * 0.4, 2 * s); ctx.fillRect(-s, -s * 0.2, 2 * s, s * 0.4);
  ctx.strokeStyle = mix(g.box, -0.5); ctx.strokeRect(-s, -s, 2 * s, 2 * s);
  ctx.beginPath(); ctx.arc(0, -s, s * 0.2, 0, Math.PI * 2); ctx.fillStyle = g.ribbon; ctx.fill(); ctx.strokeStyle = rib; ctx.stroke();
  ctx.restore();
}
function drawFetch(dt, tm) {
  if (ball) stepBall(dt);
  if (fetcher) stepFetcher(dt);
  if (!ball && !fetcher) return;
  const gy = groundY(), loose = ball && ball.state !== "lift" && ball.state !== "held";
  if (loose) {                                 // its shadow on the bottom edge, then the ball
    const up = Math.max(0, gy - R - ball.y), k = Math.max(0.25, 1 - up / 400);
    ctx.globalAlpha = 0.22 * k; ctx.fillStyle = "#191333"; ctx.beginPath(); ctx.ellipse(ball.x, gy - 1, R * 1.1 * k, R * 0.3 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    if (ball.gift) drawGift(ball.x, ball.y, R, ball.rot, ball.gift); else drawBall(ball.x, ball.y, R, ball.rot);
  }
  if (fetcher) drawDog(fetcher, fetcher.x, gy, tm);
  if (ball && fetcher && !loose && fetcher.mouth) {   // up into its mouth, then carried
    let x = fetcher.mouth.x, y = fetcher.mouth.y + (ball.gift ? R * 1.15 : 0);   // a present hangs from its mouth by the bow
    if (ball.state === "lift") {
      const k = fetcher.mode === "grab" ? Math.max(0, Math.min(1, (fetcher.p - 0.22) / 0.16)) : 1;
      x = ball.from.x + (x - ball.from.x) * k; y = ball.from.y + (y - ball.from.y) * k;
      if (k >= 1) ball.state = "held";
    }
    if (ball.gift) drawGift(x, y, R * 0.95, ball.state === "held" ? Math.sin(fetcher.ph) * 0.12 : ball.rot, ball.gift); else drawBall(x, y, R * 0.95, ball.rot);
  }
}

// ---------- moving them ----------
let last = now(), running = false;
function step(d, w, dt, tm) {
  const speed = d.u * (d.g.legs === "short" ? 2.4 : d.g.legs === "long" ? 3.4 : 2.9);
  d.blinkT -= dt; if (d.blinkT <= 0) { d.blink = 0.13; d.blinkT = rand(2, 4.5); } d.blink = Math.max(0, d.blink - dt);
  if (d.leaveAt && tm > d.leaveAt && (d.mode === "sit" || d.mode === "walk")) { d.mode = "leave"; }
  if (d.mode === "hop") {                       // hops up onto the card
    d.p = Math.min(1, d.p + dt / 0.38); d.alpha = d.p; d.hopY = (1 - d.p) * d.u * 0.9 - Math.sin(d.p * Math.PI) * d.u * 0.4;
    if (d.p >= 1) { d.mode = "walk"; d.hopY = 0; }
  } else if (d.mode === "walk" || d.mode === "walkoff") {
    const goal = d.mode === "walkoff" ? (d.face > 0 ? w - d.u * 0.9 : d.u * 0.9) : d.tx, dx = goal - d.x;
    if (Math.abs(dx) > 1) d.face = Math.sign(dx);
    const stepLen = Math.min(Math.abs(dx), speed * dt);
    d.x += Math.sign(dx) * stepLen; d.ph += stepLen / (d.u * 0.32); d.moving = Math.min(1, d.moving + dt * 6);
    d.sit = Math.max(0, d.sit - dt * 4);
    if (Math.abs(dx) <= 1) { if (d.mode === "walkoff") { d.mode = "hopdown"; d.p = 0; } else d.mode = "sit"; }
  } else if (d.mode === "sit") {                 // sits, wags, tilts its head, pants now and then
    d.moving = Math.max(0, d.moving - dt * 6); d.sit = Math.min(1, d.sit + dt * 3);
    d.tiltT -= dt; if (d.tiltT <= 0) { d.tiltTo = d.tiltTo ? 0 : pick([-0.28, 0.24]); d.tiltT = d.tiltTo ? rand(0.8, 1.4) : rand(1.5, 3.5); }
    d.tilt += ((d.tiltTo || 0) - d.tilt) * Math.min(1, dt * 8);
    d.tongueT -= dt; if (d.tongueT <= 0) { d.tongueOn = !d.tongueOn; d.tongueT = d.tongueOn ? rand(1.2, 2.5) : rand(1.5, 3); }
    d.tongue += ((d.tongueOn ? 1 : 0) - d.tongue) * Math.min(1, dt * 10);
  } else if (d.mode === "leave") {               // stands up, then trots off the nearer end
    d.sit = Math.max(0, d.sit - dt * 4); d.tilt *= 0.8; d.tongue = Math.max(0, d.tongue - dt * 6);
    if (d.sit <= 0) { d.face = d.x < w / 2 ? -1 : 1; d.mode = "walkoff"; }
  } else if (d.mode === "hopdown") {             // and hops down off the card
    d.p = Math.min(1, d.p + dt / 0.38); d.alpha = 1 - d.p; d.hopY = -Math.sin(d.p * Math.PI) * d.u * 0.35 + d.p * d.p * d.u * 1.1; d.x += d.face * d.u * 1.6 * dt;
    if (d.p >= 1) return false;
  }
  d.faceS += (d.face - d.faceS) * Math.min(1, dt * 12); if (Math.abs(d.faceS) < 0.1) d.faceS = d.face * 0.1;
  return true;
}
function frame(tm) {
  const dt = Math.min(0.033, (tm - last) / 1000); last = tm;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  if (popupOpen() || document.hidden) clearAll();
  for (const [card, d] of dogs) {
    const r = card.getBoundingClientRect();
    if (!card.isConnected || !step(d, r.width, dt, tm)) { gone(card); continue; }
    if (!fine && (r.bottom < 0 || r.top > H)) { gone(card); continue; }   // scrolled away on a phone
    if (d.mode === "walk" || d.mode === "walkoff") {                                // a paw print at every step
      if (d.nextPrint === undefined) d.nextPrint = d.ph;
      if (d.ph >= d.nextPrint) { d.nextPrint = d.ph + Math.PI / 2; d.side = d.side ? 0 : 1; prints.push({ card, x: d.x + d.face * d.u * 0.25, side: d.side, dir: d.face, born: tm, u: d.u }); }
    }
    if (r.bottom < -100 || r.top > H + 100) continue;
    drawDog(d, r.left + d.x, r.top, tm);
  }
  drawPrints(tm);
  stepBars(dt, tm);
  drawFetch(dt, tm);
  if (ball || fetcher) cv.dataset.fetch = fetcher ? fetcher.mode : "thrown"; else delete cv.dataset.fetch;   // what a fetch is up to (handy when checking)
  if ((dogs.size || prints.length || runningBars() || ball || fetcher) && on) requestAnimationFrame(frame); else { running = false; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); }
}
function kick() { if (!running && (dogs.size || runningBars() || ball || fetcher) && on) { running = true; last = now(); requestAnimationFrame(frame); } }
})();
