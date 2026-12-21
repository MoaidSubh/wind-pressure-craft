// Start page: structure layout and member depths (mirrored with the Member loads page) and five geometry views
// (3D, roof plan, long wall, end wall, frame section). Geometry only: no wind.
{
const $ = id => document.getElementById(id), T = WT, L = LD, DEG = Math.PI / 180;
const SK = 'wt-struct';

// ---------- inputs mirrored with the Member loads forms, kept on this device ----------
const mirrors = [...document.querySelectorAll('#hform [data-src], #hxform [data-src]')];
try {
  const saved = JSON.parse(localStorage.getItem(SK) || 'null');
  if (saved) mirrors.forEach(m => { const src = $(m.dataset.src); if (saved[src.id] != null) src.value = saved[src.id]; });
} catch (e) { /* ignore */ }
const keep = () => { try { localStorage.setItem(SK, JSON.stringify(Object.fromEntries(mirrors.map(m => [m.dataset.src, $(m.dataset.src).value])))); } catch (e) { /* ignore */ } };
mirrors.forEach(m => {
  const src = $(m.dataset.src);
  m.value = src.value;
  const ev = m.tagName === 'SELECT' ? 'change' : 'input';
  m.addEventListener(ev, () => { src.value = m.value; src.dispatchEvent(new Event(ev, { bubbles: true })); if (ev === 'change') src.dispatchEvent(new Event('input', { bubbles: true })); keep(); draw(); });
  src.addEventListener(ev, () => { if (m.value !== src.value) m.value = src.value; keep(); });
});
['hform', 'hxform'].forEach(id => $(id).addEventListener('submit', e => e.preventDefault()));
L.dims();

// ---------- shared drawing helpers ----------
const COL = { bg: '#06222e', skin: 'rgba(160,200,215,.16)', edge: '#e3f4f9', frame: '#ff8a3d', purlin: '#4fe0f5', girt: '#7dff4d', wcol: '#ffd400', text: '#cfe6ee', mute: '#94b6c2' };
function ctx(cv) { const [w, h, d] = T.sizeCanvas(cv), g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = COL.bg; g.fillRect(0, 0, w, h); return [g, w, h]; }
function fit(w, h, ex, ey, pad) { const sc = Math.min((w - 2 * pad) / ex, (h - 2 * pad - 18) / ey); return { sc, ox: (w - ex * sc) / 2, oy: (h + 18 + ey * sc) / 2 }; }
function seg(g, a, b, col, lw, dash) { g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]); }
function label(g, txt, x, y, col, align) { g.fillStyle = col || COL.text; g.font = '600 12px Inter, sans-serif'; g.textAlign = align || 'left'; g.fillText(txt, x, y); }
function legend(g, w, items) { let x = 10; g.font = '12px Inter, sans-serif'; g.textAlign = 'left'; for (const [c, t] of items) { g.fillStyle = c; g.fillRect(x, 10, 14, 4); g.fillStyle = COL.mute; g.fillText(t, x + 18, 16); x += 26 + g.measureText(t).width; } }
const mm = id => (parseFloat($(id).value) || 0) / 1000;

// ---------- 3D view ----------
const v3 = { yaw: -0.9, pitch: 0.45, dist: innerWidth < 500 ? 1.7 : 1.25 };
function members3D(P, R, Ly) {
  const a = P.alpha * DEG, out = [];
  for (const y of Ly.ys) out.push([[0, y, 0], [0, y, P.he], 'frame'], [[0, y, P.he], [P.B / 2, y, R.hr], 'frame'], [[P.B / 2, y, R.hr], [P.B, y, P.he], 'frame'], [[P.B, y, P.he], [P.B, y, 0], 'frame']);
  for (const s of Ly.ss) { const x = s * Math.cos(a), z = P.he + s * Math.sin(a); out.push([[x, 0, z], [x, P.L, z], 'purlin']); if (P.B - x > x + 1e-6) out.push([[P.B - x, 0, z], [P.B - x, P.L, z], 'purlin']); }
  for (const z of Ly.zs) out.push([[0, 0, z], [0, P.L, z], 'girt'], [[P.B, 0, z], [P.B, P.L, z], 'girt']);
  for (const y of [0, P.L]) {
    for (const x of Ly.xw(y ? 'yL' : 'y0').slice(1, -1)) out.push([[x, y, 0], [x, y, T.roofZ(x)], 'wcol']);
    for (const z of Ly.zg) { const xr = z <= P.he ? 0 : (z - P.he) / (R.hr - P.he) * P.B / 2; out.push([[xr, y, z], [P.B - xr, y, z], 'girt']); }
  }
  return out;
}
function draw3D(P, R, Ly) {
  const cv = $('gv3d'); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv);
  const size = Math.max(P.B, P.L, R.hr * 2), cx = P.B / 2, cy = P.L / 2, cz = R.hr * 0.4;
  const cyw = Math.cos(v3.yaw), syw = Math.sin(v3.yaw), cp = Math.cos(v3.pitch), sp = Math.sin(v3.pitch);
  const camD = size * v3.dist, foc = Math.min(w, h) * 1.25;
  const proj = q => {
    const x = q[0] - cx, y = q[1] - cy, z = q[2] - cz;
    const x1 = x * cyw + y * syw, y1 = -x * syw + y * cyw, y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp, dep = camD + y2;
    return [w / 2 + foc * x1 / dep, h * 0.58 - foc * z2 / dep, dep];
  };
  // ground grid
  const G = size * 0.9, st = size / 10;
  for (let k = -G; k <= G + 1e-6; k += st) { seg(g, proj([cx + k, cy - G, 0]), proj([cx + k, cy + G, 0]), 'rgba(79,224,245,.10)', 1); seg(g, proj([cx - G, cy + k, 0]), proj([cx + G, cy + k, 0]), 'rgba(79,224,245,.10)', 1); }
  // cladding faces, far ones first
  const faces = T.faces().map(f => ({ f, d: f.poly.reduce((s, q) => s + proj(q)[2], 0) / f.poly.length })).sort((a, b) => b.d - a.d);
  for (const { f } of faces) { const pts = f.poly.map(proj); g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fillStyle = COL.skin; g.fill(); }
  for (const [a, b, t] of members3D(P, R, Ly)) seg(g, proj(a), proj(b), COL[t], t === 'frame' ? 2.5 : t === 'wcol' ? 2 : 1.2);
  for (const f of T.faces()) { const pts = f.poly.map(proj); g.strokeStyle = 'rgba(227,244,249,.5)'; g.lineWidth = 1; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.stroke(); }
  legend(g, w, [[COL.frame, 'Frames'], [COL.purlin, 'Purlins'], [COL.girt, 'Girts'], [COL.wcol, 'Wind columns']]);
  label(g, `${P.B} × ${P.L} m, eave ${P.he} m, ridge ${R.hr.toFixed(2)} m`, w - 10, h - 10, COL.mute, 'right');
}
{ // orbit + pinch on the 3D view
  const cv = $('gv3d'), pts = new Map(); let pd = 0;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const old = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { v3.yaw += (e.clientX - old[0]) * 0.008; v3.pitch = Math.max(0.05, Math.min(1.45, v3.pitch + (e.clientY - old[1]) * 0.006)); }
    else { const [p, q] = [...pts.values()], dd = Math.hypot(p[0] - q[0], p[1] - q[1]); if (pd) v3.dist = Math.max(0.9, Math.min(5, v3.dist * pd / dd)); pd = dd; }
    draw();
  });
  const up = e => { pts.delete(e.pointerId); pd = 0; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); v3.dist = Math.max(0.9, Math.min(5, v3.dist * (1 + e.deltaY * 0.001))); draw(); }, { passive: false });
}

// ---------- roof plan (length across the screen, span up the screen) ----------
function drawPlan(P, R, Ly) {
  const cv = $('gvPlan'); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv), a = P.alpha * DEG, { sc, ox, oy } = fit(w, h, P.L, P.B, 26);
  const X = y => ox + y * sc, Y = x => oy - x * sc;
  g.fillStyle = COL.skin; g.fillRect(X(0), Y(P.B), P.L * sc, P.B * sc);
  for (const s of Ly.ss) { const x = s * Math.cos(a); seg(g, [X(0), Y(x)], [X(P.L), Y(x)], COL.purlin, 1); seg(g, [X(0), Y(P.B - x)], [X(P.L), Y(P.B - x)], COL.purlin, 1); }
  seg(g, [X(0), Y(P.B / 2)], [X(P.L), Y(P.B / 2)], COL.edge, 1.5, [6, 4]);
  for (const y of Ly.ys) seg(g, [X(y), Y(0)], [X(y), Y(P.B)], COL.frame, 2.5);
  g.strokeStyle = COL.edge; g.lineWidth = 1.5; g.strokeRect(X(0), Y(P.B), P.L * sc, P.B * sc);
  label(g, `${Ly.ys.length} frames, ${Ly.ys.length - 1} bays`, 10, 18);
  label(g, `L = ${+P.L.toFixed(3)} m`, X(P.L / 2), Y(0) + 15, COL.mute, 'center');
  label(g, `${Ly.ss.length} purlins per slope, ridge dashed`, w - 10, 18, COL.purlin, 'right');
}

// ---------- long wall elevation ----------
function drawSide(P, R, Ly) {
  const cv = $('gvSide'); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv), { sc, ox, oy } = fit(w, h, P.L, P.he, 26), X = y => ox + y * sc, Y = z => oy - z * sc;
  const dc = Math.max(1.5, mm('cd') * sc);
  g.fillStyle = COL.skin; g.fillRect(X(0), Y(P.he), P.L * sc, P.he * sc);
  for (const z of Ly.zs) seg(g, [X(0), Y(z)], [X(P.L), Y(z)], COL.girt, 1.2);
  g.fillStyle = COL.frame; for (const y of Ly.ys) g.fillRect(X(y) - dc / 2, Y(P.he), dc, P.he * sc);
  g.strokeStyle = COL.edge; g.lineWidth = 1.5; g.strokeRect(X(0), Y(P.he), P.L * sc, P.he * sc);
  seg(g, [X(0) - 8, Y(0)], [X(P.L) + 8, Y(0)], COL.mute, 1);
  label(g, `${Ly.zs.length} girt levels`, 10, 18, COL.girt);
  label(g, `L = ${+P.L.toFixed(3)} m, eave ${P.he} m`, w - 10, 18, COL.mute, 'right');
}

// ---------- end wall elevation ----------
function drawEnd(P, R, Ly) {
  const cv = $('gvEnd'); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv), { sc, ox, oy } = fit(w, h, P.B, R.hr, 26), X = x => ox + x * sc, Y = z => oy - z * sc;
  const out = [[0, 0], [0, P.he], [P.B / 2, R.hr], [P.B, P.he], [P.B, 0]];
  g.beginPath(); out.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.closePath(); g.fillStyle = COL.skin; g.fill();
  for (const z of Ly.zg) { const xr = z <= P.he ? 0 : (z - P.he) / (R.hr - P.he) * P.B / 2; seg(g, [X(xr), Y(z)], [X(P.B - xr), Y(z)], COL.girt, 1.2); }
  const dw = Math.max(1.5, mm('wd') * sc), dc = Math.max(1.5, mm('cd') * sc);
  g.fillStyle = COL.wcol; for (const x of Ly.xs.slice(1, -1)) { const zt = T.roofZ(x); g.fillRect(X(x) - dw / 2, Y(zt), dw, zt * sc); }
  // right (back) end wall columns, dashed where they differ from the left (front) wall
  for (const x of Ly.xsB.slice(1, -1)) if (!Ly.xs.some(v => Math.abs(v - x) < 0.01)) { const zt = T.roofZ(x); g.strokeStyle = '#ff6bd5'; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.strokeRect(X(x) - dw / 2, Y(zt), dw, zt * sc); g.setLineDash([]); }
  g.fillStyle = COL.frame; g.fillRect(X(0), Y(P.he), dc, P.he * sc); g.fillRect(X(P.B) - dc, Y(P.he), dc, P.he * sc);
  g.beginPath(); out.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.closePath(); g.strokeStyle = COL.edge; g.lineWidth = 1.5; g.stroke();
  label(g, `Left end wall: ${Math.max(0, Ly.xs.length - 2)} wind columns`, 10, 18, COL.wcol);
  if (Ly.xsB.slice(1, -1).some(x => !Ly.xs.some(v => Math.abs(v - x) < 0.01)) || Ly.xsB.length !== Ly.xs.length) label(g, `Right end wall (dashed): ${Math.max(0, Ly.xsB.length - 2)}`, w - 10, 18, '#ff6bd5', 'right');
  label(g, `B = ${+P.B.toFixed(3)} m`, X(P.B / 2), Y(0) + 15, COL.mute, 'center');
}

// ---------- frame section: skin, member depths and centrelines ----------
function drawFrame(P, R) {
  const cv = $('gvFrame'); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv), { sc, ox, oy } = fit(w, h, P.B, R.hr, 26), X = x => ox + x * sc, Y = z => oy - z * sc;
  const a = P.alpha * DEG, ta = Math.tan(a), ca = Math.cos(a), hg = mm('gd'), hp = mm('pd'), dc = mm('cd'), dr = mm('rd');
  const poly = (pts, fill, stroke, lw) => { g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); } };
  // skin (outer line of the cladding)
  poly([[0, 0], [0, P.he], [P.B / 2, R.hr], [P.B, P.he], [P.B, 0]], COL.skin, COL.edge, 1.5);
  // columns: outer face hg inside the skin, depth dc
  const zIn = x => P.he + x * ta - hp / ca; // underside of purlins at x from the left wall
  const c0 = hg, c1 = hg + dc;
  poly([[c0, 0], [c0, zIn(c0)], [c1, zIn(c1)], [c1, 0]], 'rgba(255,138,61,.55)', COL.frame);
  poly([[P.B - c0, 0], [P.B - c0, zIn(c0)], [P.B - c1, zIn(c1)], [P.B - c1, 0]], 'rgba(255,138,61,.55)', COL.frame);
  // rafters: top hp below the skin, depth dr
  const rz = (x, off) => R.hr - (P.B / 2 - x) * ta - off / ca;
  poly([[c0, rz(c0, hp)], [P.B / 2, rz(P.B / 2, hp)], [P.B / 2, rz(P.B / 2, hp + dr)], [c0, rz(c0, hp + dr)]], 'rgba(255,138,61,.55)', COL.frame);
  const rzR = (x, off) => R.hr - (x - P.B / 2) * ta - off / ca;
  poly([[P.B / 2, rzR(P.B / 2, hp)], [P.B - c0, rzR(P.B - c0, hp)], [P.B - c0, rzR(P.B - c0, hp + dr)], [P.B / 2, rzR(P.B / 2, hp + dr)]], 'rgba(255,138,61,.55)', COL.frame);
  // centrelines used by the export
  const xL = hg + dc / 2, zE = P.he + xL * ta - (hp + dr / 2) / ca, zR = R.hr - (hp + dr / 2) / ca;
  g.setLineDash([6, 4]); g.strokeStyle = '#ffffff'; g.lineWidth = 1.2; g.beginPath();
  [[xL, 0], [xL, zE], [P.B / 2, zR], [P.B - xL, zE], [P.B - xL, 0]].forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.stroke(); g.setLineDash([]);
  label(g, `Column ${Math.round(dc * 1000)} mm, rafter ${Math.round(dr * 1000)} mm`, 10, 18, COL.frame);
  label(g, `girt ${Math.round(hg * 1000)}, purlin ${Math.round(hp * 1000)} mm; centreline dashed`, w - 10, 18, COL.mute, 'right');
  label(g, `${$('base').value === 'fixed' ? 'Fixed' : 'Pinned'} bases`, X(P.B / 2), Y(0) + 15, COL.mute, 'center');
}

// ---------- draw all five ----------
let queued = false;
function draw() {
  if (queued) return; queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (T.state.page !== 'home' || !T.R) return;
    const P = T.P, R = T.R, Ly = L.layout();
    $('hBayNote').textContent = Ly.note;
    drawPlan(P, R, Ly); drawSide(P, R, Ly); drawEnd(P, R, Ly); drawFrame(P, R); draw3D(P, R, Ly);
  });
}
T.hooks.push(draw);
addEventListener('resize', draw);
draw();
window.GEO = { draw };
}
