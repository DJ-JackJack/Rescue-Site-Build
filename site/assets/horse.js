/* The Willow Woods horse. Only on the Willow Woods page (its own script, loaded by that page).
   - When the page sits still for about 5 seconds (no mouse movement, scrolling, typing or touching), a horse gallops
     across the screen, slows to a stop in the middle, rears up on its hind legs pawing the air with a little whinny,
     comes back down with a puff of dust, and gallops off the other side. About 7 seconds in all.
   - A new horse each time: bay, chestnut, black, dappled gray, palomino, buckskin or paint, sometimes with a white
     blaze, a star or white socks. In December (by the visitor's own date) it's a reindeer instead: antlers, a pale
     shaggy neck, a white rump and tail, and a red collar with jingle bells, kicking up snow instead of dust. It runs at a random height on the screen (below the menu bar, with room above it
     to rear), with a soft shadow under it.
   - Once a horse has been, someone has to move or scroll before another can come, and there are at least 30 seconds
     between horses, so someone reading quietly doesn't get a parade.
   - Not while a pop-up window or the menu is open, or while the page's photos or pencils are being edited. A pop-up
     opening sends it away.
   - Drawn on a see-through layer that clicks pass through. It follows the birds' switch ("Hide the animals",
     localStorage "tt-birds", and "tt-animals" when it changes) and is off for anyone whose device asks for less
     motion. While checking, canvas.horse has data-horse set to what it's doing (in, settle, rear, pause or out), and
     data-kind to horse or reindeer. */
(() => {
if ((window.SITE || {}).scope !== "willow-woods") return;
const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
let on = !reduce;
try { const v = localStorage.getItem("tt-birds"); if (v) on = v === "on"; } catch {}

const cv = document.createElement("canvas");
cv.className = "horse"; cv.setAttribute("aria-hidden", "true");
document.body.appendChild(cv);
const ctx = cv.getContext("2d");
const probe = document.createElement("div");   // measures the phone's home-bar gap at the bottom of the screen
probe.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none";
document.body.appendChild(probe);
let W = 0, H = 0, dpr = 1, safeBottom = 0;
function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; safeBottom = probe.offsetHeight || 0; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
resize(); addEventListener("resize", resize);
const now = () => performance.now();
const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (hex, amt) => { const to = amt < 0 ? 0 : 255, p = Math.abs(amt); return "#" + rgb(hex).map(c => Math.round(c + (to - c) * p).toString(16).padStart(2, "0")).join(""); };
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const popupOpen = () => !!document.querySelector("dialog[open]");
const december = new Date().getMonth() === 11;   // a reindeer instead, by the visitor's own date
const pageHeader = document.querySelector("body > header");
const headerBottom = () => { const r = pageHeader && pageHeader.getBoundingClientRect(); return r && r.bottom > 0 ? r.bottom : 0; };

// ---------- a new horse ----------
const COATS = [
  { name: "bay", c: "#8B4A2B", mane: "#241A15", points: "#2A201B" },
  { name: "chestnut", c: "#A9582C", mane: "#8C431F" },
  { name: "black", c: "#2D2829", mane: "#171314" },
  { name: "gray", c: "#C3C0BB", mane: "#7E7A75", dapple: "#AAA7A1" },
  { name: "palomino", c: "#DDAA52", mane: "#F5EBD2" },
  { name: "buckskin", c: "#D1A86C", mane: "#241A15", points: "#2A201B" },
  { name: "paint", c: "#F4F0E8", mane: "#3B2B22", patch: "#7D4B2C" },
];
const WHITE = "#F8F5EF";
// December: reindeer, with a pale shaggy neck, a white rump and tail, dark legs, and a red collar with jingle bells
const REINDEER = [
  { name: "reindeer", c: "#8B6B4F", face: "#6F5541", neck: "#ECE3D2", points: "#4A3A2E", rump: "#F6F2EA" },
  { name: "dark brown reindeer", c: "#6F5442", face: "#5A4434", neck: "#E4D9C4", points: "#3B2E25", rump: "#F3EEE4" },
  { name: "pale reindeer", c: "#C9BFB1", face: "#A59988", neck: "#F6F1E8", points: "#6E6155", rump: "#FBF9F4" },
];
function newHorse() {
  if (december) { const coat = pick(REINDEER); return { kind: "reindeer", coat, line: mix(coat.c, -0.55), face: "none", socks: [false, false, false, false], patches: [], dapples: [] }; }
  const coat = pick(COATS);
  const h = { coat, line: mix(coat.c, coat.name === "black" ? -0.45 : -0.55),
    face: coat.name === "paint" ? pick(["blaze", "blaze", "none"]) : pick(["none", "none", "blaze", "star"]),
    socks: [0, 1, 2, 3].map(() => Math.random() < 0.22),
    patches: coat.patch ? Array.from({ length: 4 }, () => ({ x: rand(-0.5, 0.3), y: rand(-0.95, -0.62), rx: rand(0.1, 0.19), ry: rand(0.07, 0.13), a: rand(-0.5, 0.5) })) : [],
    dapples: coat.dapple ? Array.from({ length: 11 }, () => ({ x: rand(-0.48, 0.28), y: rand(-0.9, -0.62), r: rand(0.022, 0.04) })) : [] };
  return h;
}

// ---------- drawing a horse: side on, facing right, hooves on y = 0 ----------
function limb(pts, ws, color, lower, line, lw) {        // a two-part leg: outline first, then color
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 2; i++) {
    ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.strokeStyle = pass ? (i ? lower : color) : line; ctx.lineWidth = ws[i] + (pass ? 0 : lw * 2); ctx.stroke();
  }
}
function hoof(K, Hf, L, line, lw, dark) {
  const a = Math.atan2(Hf.y - K.y, Hf.x - K.x) - Math.PI / 2;
  ctx.save(); ctx.translate(Hf.x, Hf.y); ctx.rotate(a);
  ctx.beginPath(); ctx.moveTo(-L * 0.04, -L * 0.012); ctx.lineTo(L * 0.042, -L * 0.012); ctx.lineTo(L * 0.058, L * 0.05); ctx.lineTo(-L * 0.045, L * 0.05); ctx.closePath();
  ctx.fillStyle = dark; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke();
  ctx.restore();
}
function ik(J, T, l1, l2, bend) {                        // where the knee goes, reaching from J to T
  const dx = T.x - J.x, dy = T.y - J.y, d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(l1 + l2 - 0.01, Math.hypot(dx, dy) || 0.01));
  const a = Math.atan2(dy, dx), c = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), ang = a + bend * Math.acos(c);
  const K = { x: J.x + Math.cos(ang) * l1, y: J.y + Math.sin(ang) * l1 }, ex = T.x - K.x, ey = T.y - K.y, e = Math.hypot(ex, ey) || 1;
  return { K, F: { x: K.x + ex / e * l2, y: K.y + ey / e * l2 } };
}
// far front, near front, far hind, near hind: where each hoof rests, and when it lands in the stride
const LEGS = [{ front: true, bx: 0.31, off: 0.4, far: true }, { front: true, bx: 0.24, off: 0.5, far: false }, { front: false, bx: -0.27, off: 0, far: true }, { front: false, bx: -0.35, off: 0.1, far: false }];
function legPoses(h, T, Jh, Jf) {
  const L = h.L, sp = h.sp, k = h.rearS, w = Math.min(1, sp * 3), A = L * (0.05 + 0.24 * sp), sf = 0.4;
  return LEGS.map((g, i) => {
    const J = g.front ? T(Jf.x, Jf.y) : T(Jh.x, Jh.y), l1 = (g.front ? 0.29 : 0.34) * L, l2 = (g.front ? 0.34 : 0.38) * L;
    const p = (((h.cycle + g.off) % 1) + 1) % 1;
    let hx, hy;
    if (p < sf) { const u = p / sf; hx = A * (1 - 2 * u); hy = 0; }
    else { const u = (p - sf) / (1 - sf); hx = -A + A * (1 - Math.cos(Math.PI * u)); hy = -Math.sin(Math.PI * u) * L * (g.front ? 0.2 : 0.13) * (0.4 + 0.6 * sp); }
    let tx = g.bx * L + hx * w, ty = -0.05 * L + hy * w;
    if (!g.front) { tx = lerp(tx, Jh.x + (g.far ? 0.08 : -0.03) * L + 0.05 * L * k, ease(k)); ty = lerp(ty, -0.05 * L, ease(k)); }   // stepping under, to rear
    let { K, F } = ik(J, { x: tx, y: ty }, l1, l2, g.front ? -1 : 1);
    if (g.front && k > 0) {                                // rearing: forelegs fold up and paw the air
      const a1 = 1.15 + 0.42 * Math.sin(h.paw + (g.far ? 0 : Math.PI)), a2 = a1 - 2.25;
      const kb = { x: Jf.x + Math.sin(a1) * l1, y: Jf.y + Math.cos(a1) * l1 }, fb = { x: kb.x + Math.sin(a2) * l2, y: kb.y + Math.cos(a2) * l2 };
      const K2 = T(kb.x, kb.y), F2 = T(fb.x, fb.y), e = ease(k);
      K = { x: lerp(K.x, K2.x, e), y: lerp(K.y, K2.y, e) }; F = { x: lerp(F.x, F2.x, e), y: lerp(F.y, F2.y, e) };
    }
    return { g, J, K, F, p, l1, l2, sock: h.socks[i] };
  });
}
function drawLeg(h, leg, lw) {
  const L = h.L, c = h.coat, far = leg.g.far, base = far ? mix(c.c, -0.16) : c.c;
  const lower = leg.sock ? (far ? "#E4E0D8" : WHITE) : c.points ? (far ? mix(c.points, -0.1) : c.points) : base;
  const ws = leg.g.front ? [L * 0.11, L * 0.07] : [L * 0.14, L * 0.075];
  limb([leg.J, leg.K, leg.F], ws, base, lower, h.line, lw);
  hoof(leg.K, leg.F, L, h.line, lw * 0.8, c.name === "paint" || c.name === "gray" || c.name === "palomino" ? "#5B4F45" : "#2B2522");
}
function antler(poll, thH, L, line, lw, col, far) {       // a branching antler, set at the top of the head
  ctx.save(); ctx.translate(poll.x, poll.y); ctx.rotate(thH - 1.05); if (far) ctx.translate(L * 0.035, -L * 0.012);
  const tines = [[-0.012, -0.05, 0.1, -0.1], [-0.07, -0.2, 0.035, -0.3], [-0.078, -0.33, -0.17, -0.43], [-0.07, -0.41, 0.0, -0.53]];
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass ? col : line; ctx.lineCap = "round";
    ctx.lineWidth = L * 0.04 + (pass ? 0 : lw * 2);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-0.1 * L, -0.2 * L, -0.08 * L, -0.33 * L); ctx.quadraticCurveTo(-0.06 * L, -0.45 * L, 0.05 * L, -0.52 * L); ctx.stroke();
    ctx.lineWidth = L * 0.028 + (pass ? 0 : lw * 2);
    for (const [x0, y0, x1, y1] of tines) { ctx.beginPath(); ctx.moveTo(x0 * L, y0 * L); ctx.quadraticCurveTo(((x0 + x1) / 2 - 0.012) * L, ((y0 + y1) / 2) * L, x1 * L, y1 * L); ctx.stroke(); }
  }
  ctx.restore();
}
function drawHorse(h, X, Y, tm) {
  const L = h.L, c = h.coat, line = h.line, lw = Math.max(1.2, L * 0.022), sp = h.sp, r = h.rearS, deer = h.kind === "reindeer";
  const cyc = h.cycle * Math.PI * 2;
  const Jh = { x: -0.3 * L, y: -0.66 * L }, Jf = { x: 0.27 * L, y: -0.6 * L };
  const bob = -(0.5 + 0.5 * Math.cos(cyc)) * 0.045 * L * sp, phi = -0.92 * r + Math.sin(cyc) * 0.045 * sp;
  const off = { x: 0.05 * L * r, y: 0.06 * L * r + bob }, cs = Math.cos(phi), sn = Math.sin(phi);
  const T = (px, py) => { const dx = px - Jh.x, dy = py - Jh.y; return { x: Jh.x + off.x + dx * cs - dy * sn, y: Jh.y + off.y + dx * sn + dy * cs }; };
  const legs = legPoses(h, T, Jh, Jf);
  h.hooves = legs.map(l => ({ x: X + h.dir * l.F.x, y: Y + l.F.y + 0.05 * L, p: l.p, front: l.g.front }));
  ctx.save(); ctx.translate(X, Y); ctx.scale(h.dir, 1); ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.beginPath(); ctx.ellipse(lerp(-0.02, -0.26, r) * L, 0, lerp(0.62, 0.32, r) * L * (1 - 0.15 * sp * Math.abs(Math.sin(cyc))), 0.06 * L, 0, 0, Math.PI * 2);   // its shadow on the ground
  ctx.fillStyle = "rgba(25,19,51,.16)"; ctx.fill();
  drawLeg(h, legs[0], lw); drawLeg(h, legs[2], lw);      // the far legs, behind

  ctx.save(); ctx.translate(Jh.x + off.x, Jh.y + off.y); ctx.rotate(phi); ctx.translate(-Jh.x, -Jh.y);   // the body, rocking and rearing
  // the tail, behind the body
  const tA = lerp(lerp(1.95, 2.85, sp), 2.45, r) + Math.sin(tm / 1000 * 2.2) * 0.12 * (1 - sp), tb = { x: -0.5 * L, y: -0.9 * L };
  const strands = (base, ang, len, n, spread, width, wave, color) => {
    for (let pass = 0; pass < 2; pass++) for (let s = 0; s < n; s++) {
      const a = ang + (s - (n - 1) / 2) * spread, dx = Math.cos(a), dy = Math.sin(a), wv = Math.sin(tm / 1000 * 11 + s * 1.7) * wave;
      const sx = base.x + s * width * 0.15, sy = base.y + s * width * 0.1;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + dx * len * 0.5 - dy * wv, sy + dy * len * 0.5 + dx * wv, sx + dx * len + dy * wv * 0.5, sy + dy * len - dx * wv * 0.5);
      ctx.strokeStyle = pass ? color : line; ctx.lineWidth = width + (pass ? 0 : lw * 2); ctx.stroke();
    }
  };
  if (deer) strands({ x: -0.5 * L, y: -0.93 * L }, lerp(3.75, 3.45, sp) + Math.sin(tm / 1000 * 6) * 0.12 * (1 - sp), L * 0.12, 3, 0.32, L * 0.06, L * 0.01, c.rump);   // a short white tail
  else strands(tb, tA, L * 0.56, 4, 0.09, L * 0.075, L * 0.05 * (0.3 + sp), c.mane);
  // body and neck as one shape: outline first, then fill
  const thN = lerp(lerp(1.0, 0.7, sp), 0.62, r), dir = { x: Math.cos(thN), y: -Math.sin(thN) }, perp = { x: -Math.sin(thN), y: -Math.cos(thN) };
  const Wb = { x: 0.14 * L, y: -0.95 * L }, Fb = { x: 0.4 * L, y: -0.68 * L }, mid = { x: (Wb.x + Fb.x) / 2, y: (Wb.y + Fb.y) / 2 };
  const E = { x: mid.x + dir.x * 0.42 * L, y: mid.y + dir.y * 0.42 * L }, P = { x: E.x + perp.x * 0.085 * L, y: E.y + perp.y * 0.085 * L }, Tq = { x: E.x - perp.x * 0.085 * L, y: E.y - perp.y * 0.085 * L };
  const crest = { x: Wb.x + dir.x * 0.24 * L + perp.x * 0.07 * L, y: Wb.y + dir.y * 0.24 * L + perp.y * 0.07 * L };
  const body = new Path2D();
  const capsule = (path, p, q, rr) => { const a = Math.atan2(q.y - p.y, q.x - p.x); path.moveTo(q.x + Math.cos(a - Math.PI / 2) * rr, q.y + Math.sin(a - Math.PI / 2) * rr); path.arc(q.x, q.y, rr, a - Math.PI / 2, a + Math.PI / 2); path.arc(p.x, p.y, rr, a + Math.PI / 2, a + Math.PI * 1.5); path.closePath(); };
  const oval = (path, x, y, rx, ry, rot) => { path.moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx); path.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); path.closePath(); };
  capsule(body, { x: -0.28 * L, y: -0.76 * L }, { x: 0.22 * L, y: -0.76 * L }, 0.2 * L);
  oval(body, -0.33 * L, -0.8 * L, 0.2 * L, 0.21 * L, 0);
  oval(body, 0.29 * L, -0.74 * L, 0.16 * L, 0.2 * L, 0);
  oval(body, 0.08 * L, -0.9 * L, 0.2 * L, 0.08 * L, 0);
  body.moveTo(Wb.x, Wb.y); body.quadraticCurveTo(crest.x, crest.y, P.x, P.y); body.lineTo(Tq.x, Tq.y);
  body.quadraticCurveTo(Fb.x + dir.x * 0.18 * L, Fb.y + dir.y * 0.18 * L, Fb.x, Fb.y); body.closePath();
  ctx.lineWidth = lw * 2; ctx.strokeStyle = line; ctx.stroke(body); ctx.fillStyle = c.c; ctx.fill(body);
  if (deer) {                                              // a pale neck and a white rump
    ctx.save(); ctx.clip(body);
    const nc = { x: lerp(mid.x, E.x, 0.45), y: lerp(mid.y, E.y, 0.45) };
    ctx.beginPath(); ctx.ellipse(nc.x, nc.y, 0.3 * L, 0.15 * L, Math.atan2(dir.y, dir.x), 0, Math.PI * 2); ctx.fillStyle = c.neck; ctx.fill();
    ctx.beginPath(); ctx.ellipse(-0.47 * L, -0.84 * L, 0.09 * L, 0.14 * L, 0.2, 0, Math.PI * 2); ctx.fillStyle = c.rump; ctx.fill();
    ctx.restore();
  }
  if (h.patches.length || h.dapples.length) {
    ctx.save(); ctx.clip(body);
    for (const q of h.patches) { ctx.beginPath(); ctx.ellipse(q.x * L, q.y * L, q.rx * L, q.ry * L, q.a, 0, Math.PI * 2); ctx.fillStyle = c.patch; ctx.fill(); }
    for (const q of h.dapples) { ctx.beginPath(); ctx.arc(q.x * L, q.y * L, q.r * L, 0, Math.PI * 2); ctx.fillStyle = c.dapple; ctx.fill(); }
    ctx.restore();
  }
  if (deer) {
    // a shaggy pale beard hanging from the throat
    for (let pass = 0; pass < 2; pass++) for (let s = 0; s < 5; s++) {
      const t = 0.15 + s * 0.17, bx = lerp(Tq.x, Fb.x, t), by = lerp(Tq.y, Fb.y, t);
      const wv = Math.sin(tm / 1000 * 9 + s) * L * 0.015 * (0.3 + sp), len = L * (0.08 + 0.03 * Math.sin(s * 2.1 + 1));
      const vx = -0.25 - 0.35 * sp, vy = 1, vl = Math.hypot(vx, vy);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + vx / vl * len * 0.5 + wv, by + vy / vl * len * 0.5, bx + vx / vl * len, by + vy / vl * len);
      ctx.strokeStyle = pass ? c.neck : line; ctx.lineWidth = L * 0.045 + (pass ? 0 : lw * 2); ctx.stroke();
    }
    // a red collar with jingle bells, jiggling as it runs
    const t1 = 0.55, i1 = 1 - t1, c1 = { x: i1 * i1 * P.x + 2 * i1 * t1 * crest.x + t1 * t1 * Wb.x, y: i1 * i1 * P.y + 2 * i1 * t1 * crest.y + t1 * t1 * Wb.y };
    const c2 = { x: lerp(Tq.x, Fb.x, 0.5), y: lerp(Tq.y, Fb.y, 0.5) }, cc = { x: (c1.x + c2.x) / 2 + dir.x * 0.04 * L, y: (c1.y + c2.y) / 2 + dir.y * 0.04 * L };
    for (let pass = 0; pass < 2; pass++) { ctx.beginPath(); ctx.moveTo(c1.x, c1.y); ctx.quadraticCurveTo(cc.x, cc.y, c2.x, c2.y); ctx.strokeStyle = pass ? "#C8323A" : line; ctx.lineWidth = L * 0.055 + (pass ? 0 : lw * 2); ctx.stroke(); }
    for (const k of [0.55, 0.78, 1]) {
      const it = 1 - k, bx = it * it * c1.x + 2 * it * k * cc.x + k * k * c2.x + Math.sin(tm / 1000 * 18 + k * 5) * L * 0.012 * (0.2 + sp), by = it * it * c1.y + 2 * it * k * cc.y + k * k * c2.y + L * 0.03;
      ctx.beginPath(); ctx.arc(bx, by, L * 0.028, 0, Math.PI * 2); ctx.fillStyle = "#E9B949"; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = "#8A6418"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx - L * 0.012, by + L * 0.01); ctx.lineTo(bx + L * 0.012, by + L * 0.01); ctx.stroke();
    }
  } else
  // the mane, along the top of the neck
  for (let pass = 0; pass < 2; pass++) for (let s = 0; s < 6; s++) {
    const t = 0.08 + s * 0.17, it = 1 - t;
    const bx = it * it * P.x + 2 * it * t * crest.x + t * t * Wb.x, by = it * it * P.y + 2 * it * t * crest.y + t * t * Wb.y;
    const fl = 0.35 + 0.3 * sp, vx = -dir.x * 0.75 + perp.x * fl, vy = -dir.y * 0.75 + perp.y * fl, vl = Math.hypot(vx, vy);
    const wv = Math.sin(tm / 1000 * 13 + s * 1.3) * L * 0.025 * (0.3 + sp), len = L * 0.13;
    ctx.beginPath(); ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + vx / vl * len * 0.5 + perp.x * wv, by + vy / vl * len * 0.5 + perp.y * wv, bx + vx / vl * len, by + vy / vl * len);
    ctx.strokeStyle = pass ? c.mane : line; ctx.lineWidth = L * 0.06 + (pass ? 0 : lw * 2); ctx.stroke();
  }
  // the head
  const thH = lerp(lerp(1.05, 0.78, sp), 1.4, r) + Math.sin(h.paw * 0.7) * 0.1 * r;
  const dH = { x: Math.cos(thH), y: Math.sin(thH) }, pH = { x: Math.sin(thH), y: -Math.cos(thH) };
  const at = (a, b) => ({ x: E.x + dH.x * a * L + pH.x * b * L, y: E.y + dH.y * a * L + pH.y * b * L });
  const poll = at(-0.01, 0.08), headC = c.face || c.c;
  if (deer) antler(poll, thH, L, line, lw, "#C4AE88", true);   // the far antler, behind
  for (const [k, col] of [[0.03, mix(headC, -0.16)], [-0.02, headC]]) {     // ears
    const b1 = at(-0.03 + k, 0.07), b2 = at(0.03 + k, 0.09), tip = deer ? at(-0.09 + k, 0.16) : at(-0.05 + k, 0.21);
    ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.quadraticCurveTo(tip.x - dH.x * L * 0.02, tip.y - dH.y * L * 0.02, tip.x, tip.y); ctx.lineTo(b2.x, b2.y); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke();
  }
  const head = new Path2D(), S = at(0.1, 0), M = at(0.34, 0.005);
  oval(head, S.x, S.y, 0.14 * L, 0.1 * L, thH);
  capsule(head, S, M, 0.072 * L);
  oval(head, M.x, M.y, 0.088 * L, 0.078 * L, thH);
  const jaw = at(0.05, -0.03); oval(head, jaw.x, jaw.y, 0.09 * L, 0.09 * L, 0);
  ctx.lineWidth = lw * 2; ctx.strokeStyle = line; ctx.stroke(head); ctx.fillStyle = headC; ctx.fill(head);
  if (deer) {                                              // a pale muzzle and eye ring, and a dark nose
    ctx.save(); ctx.clip(head); ctx.fillStyle = c.neck;
    ctx.beginPath(); ctx.ellipse(M.x, M.y, 0.075 * L, 0.068 * L, thH, 0, Math.PI * 2); ctx.fill();
    const er = at(0.1, 0.045); ctx.beginPath(); ctx.arc(er.x, er.y, L * 0.036, 0, Math.PI * 2); ctx.fill();
    const nz = at(0.41, 0.03); ctx.beginPath(); ctx.ellipse(nz.x, nz.y, L * 0.042, L * 0.032, thH, 0, Math.PI * 2); ctx.fillStyle = "#231C18"; ctx.fill();
    ctx.restore();
  }
  if (h.face !== "none") {
    ctx.save(); ctx.clip(head); ctx.fillStyle = WHITE;
    if (h.face === "blaze") { const a = at(0.06, 0.075), b = at(0.4, 0.05); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineWidth = L * 0.045; ctx.strokeStyle = WHITE; ctx.stroke(); }
    else { const s0 = at(0.06, 0.075); ctx.beginPath(); ctx.ellipse(s0.x, s0.y, L * 0.025, L * 0.02, thH, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  const eye = at(0.1, 0.045); ctx.beginPath(); ctx.arc(eye.x, eye.y, L * 0.024, 0, Math.PI * 2); ctx.fillStyle = "#1A1515"; ctx.fill();
  ctx.beginPath(); ctx.arc(eye.x + pH.x * L * 0.008 + dH.x * L * 0.006, eye.y + pH.y * L * 0.008 + dH.y * L * 0.006, L * 0.008, 0, Math.PI * 2); ctx.fillStyle = "#FFFFFF"; ctx.fill();
  if (!deer) { const nos = at(0.38, 0.03); ctx.beginPath(); ctx.ellipse(nos.x, nos.y, L * 0.018, L * 0.011, thH, 0, Math.PI * 2); ctx.fillStyle = mix(c.c, -0.6); ctx.fill(); }
  const m1 = at(0.4, -0.04), m2 = at(0.3, -0.055); ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = line; ctx.stroke();
  if (deer) antler(poll, thH, L, line, lw, "#DCC7A1", false);   // the near antler
  // forelock
  if (!deer) for (let pass = 0; pass < 2; pass++) { const f2 = at(0.1, 0.07 + Math.sin(tm / 1000 * 9) * 0.01 * (0.3 + sp)); ctx.beginPath(); ctx.moveTo(poll.x, poll.y); ctx.quadraticCurveTo(at(0.05, 0.1).x, at(0.05, 0.1).y, f2.x, f2.y); ctx.strokeStyle = pass ? c.mane : line; ctx.lineWidth = L * 0.05 + (pass ? 0 : lw * 2); ctx.stroke(); }
  if (h.neigh > 0) {                                       // a whinny while it's up
    ctx.globalAlpha = Math.min(1, h.neigh / 0.3); ctx.strokeStyle = line; ctx.lineWidth = lw;
    const n0 = at(0.46, -0.02);
    for (const rr of [0.07, 0.12]) { ctx.beginPath(); ctx.arc(n0.x, n0.y, rr * L, thH - 0.7, thH + 0.5); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();                                           // back out of the body's frame

  drawLeg(h, legs[3], lw); drawLeg(h, legs[1], lw);       // the near legs, in front
  ctx.restore();
}

// ---------- a little dust where the hooves land ----------
const dust = [];
function puff(x, y, big) { for (let i = 0; i < (big ? 4 : 2); i++) dust.push({ x: x + rand(-6, 6), y: y - rand(0, 4), r: rand(3, big ? 8 : 5), vx: rand(-14, 14), born: now(), life: big ? 700 : 500, snow: !!(horse && horse.kind) }); }
function drawDust(tm) {
  for (let i = dust.length - 1; i >= 0; i--) {
    const d = dust[i], age = (tm - d.born) / d.life;
    if (age >= 1) { dust.splice(i, 1); continue; }
    ctx.globalAlpha = (d.snow ? 0.7 : 0.35) * (1 - age); ctx.fillStyle = d.snow ? "#CFDCEB" : "#A89580";   // snow, or dust
    ctx.beginPath(); ctx.arc(d.x + d.vx * age, d.y - age * 6, d.r * (1 + age * 1.4), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------- its run: in, stop in the middle, rear, and off the other side ----------
let horse = null;
const ground = () => H - safeBottom;
function startHorse() {
  const dir = Math.random() < 0.5 ? 1 : -1, L = fine ? 72 : 54, vmax = Math.max(170, Math.min(430, W * 0.34));
  const top = Math.min(ground(), headerBottom() + 1.75 * L + 16), gy = rand(top, ground());   // a different height each time, with room above to rear
  horse = Object.assign(newHorse(), { L, dir, gy, x: dir > 0 ? -1.3 * L : W + 1.3 * L, v: vmax, vmax, mode: "in", t: 0, cycle: 0, sp: 1, rearS: 0, paw: 0, neigh: 0, lastP: [0, 0, 0, 0] });
  kick();
}
function stepHorse(dt) {
  const h = horse; h.t += dt;
  if (h.mode === "in") {                                  // gallops in, slowing to a stop in the middle
    const d = (W / 2 - h.dir * 0.02 * h.L - h.x) * h.dir, brake = 2.6 * h.L;
    if (d <= 0.5) { h.v = 0; h.mode = "settle"; h.t = 0; }
    else { h.v = Math.max(30, h.vmax * Math.min(1, Math.sqrt(d / brake))); h.x += h.dir * Math.min(d, h.v * dt); }
  } else if (h.mode === "settle") { h.v = 0; if (h.t > 0.35) { h.mode = "rear"; h.t = 0; } }
  else if (h.mode === "rear") {                           // up on its hind legs, pawing the air, then back down
    const up = 0.55, hold = 1.2, down = 0.45;
    h.paw += dt * 8;
    h.rearS = h.t < up ? ease(h.t / up) : h.t < up + hold ? 1 - 0.03 * (1 - Math.cos(h.paw)) : 1 - ease(Math.min(1, (h.t - up - hold) / down));
    h.neigh = h.t > 0.35 && h.t < up + hold ? Math.min(0.6, h.neigh + dt * 3) : Math.max(0, h.neigh - dt * 4);
    if (h.t >= up + hold + down) { h.rearS = 0; h.mode = "pause"; h.t = 0; for (const f of (h.hooves || []).filter(f => f.front)) puff(f.x, h.gy, true); }
  } else if (h.mode === "pause") { if (h.t > 0.35) { h.mode = "out"; h.t = 0; } }
  else if (h.mode === "out") {                            // and gallops off the other side
    h.v = h.vmax * Math.min(1, 0.15 + h.t / 0.9); h.x += h.dir * h.v * dt;
    if (h.x < -1.6 * h.L || h.x > W + 1.6 * h.L) { horse = null; return; }
  }
  h.sp = h.v / h.vmax;
  const A = h.L * (0.05 + 0.24 * h.sp);
  h.cycle += h.v * 0.4 / (2 * A) * dt;
}

// ---------- each frame, only while a horse or its dust is out ----------
let last = now(), running = false;
function frame(tm) {
  const dt = Math.min(0.033, (tm - last) / 1000); last = tm;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  if (!on || popupOpen() || document.hidden) { horse = null; dust.length = 0; }   // a pop-up (or the tab going away) sends it off
  if (horse) {
    stepHorse(dt);
    if (horse) {
      horse.gy = Math.min(horse.gy, ground());            // (if the window got shorter)
      drawHorse(horse, horse.x, horse.gy, tm);
      if (horse.sp > 0.45) horse.hooves.forEach((f, i) => { if (f.p < horse.lastP[i]) puff(f.x, horse.gy, false); horse.lastP[i] = f.p; });   // a hoof just landed
    }
  }
  drawDust(tm);
  if (horse) { cv.dataset.horse = horse.mode; cv.dataset.kind = horse.kind || "horse"; } else delete cv.dataset.horse;   // what it's doing (handy when checking)
  if (horse || dust.length) requestAnimationFrame(frame);
  else { running = false; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); }
}
function kick() { if (!running && on) { running = true; last = now(); requestAnimationFrame(frame); } }

// ---------- waiting for the page to sit still ----------
const IDLE = 5000, GAP = 30000;
let lastActive = now(), armed = true, nextOk = 0;
for (const ev of ["pointermove", "pointerdown", "keydown", "wheel", "scroll", "touchstart"]) addEventListener(ev, () => { lastActive = now(); armed = true; }, { passive: true, capture: true });
setInterval(() => {
  const t = now();
  if (!on || horse || !armed || document.hidden || t < nextOk || t - lastActive < IDLE) return;
  if (popupOpen() || document.querySelector("#menu.open, #editmenu:not([hidden])")) return;
  if (document.body.classList.contains("penmode") || document.body.classList.contains("ppmode")) return;   // editing on the page
  armed = false; nextOk = t + GAP;
  startHorse();
}, 250);
addEventListener("tt-animals", e => { on = !!(e.detail && e.detail.on); if (!on) { horse = null; dust.length = 0; } });
})();
