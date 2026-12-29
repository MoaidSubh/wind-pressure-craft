// Start page: structure layout and member depths (mirrored with the Member loads page) and five geometry views
// (3D, roof plan, side wall, end wall, frame section). Geometry only: no wind.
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
const COL = { bg: '#06222e', skin: 'rgba(160,200,215,.16)', edge: '#e3f4f9', frame: '#ff8a3d', purlin: '#4fe0f5', girt: '#7dff4d', windp: '#ff5a5a', wcol: '#ffd400', brace: '#ff6bd5', sag: '#c9a7ff', block: '#a39482', text: '#cfe6ee', mute: '#94b6c2' };
function ctx(cv) { const [w, h, d] = T.sizeCanvas(cv), g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = COL.bg; g.fillRect(0, 0, w, h); return [g, w, h]; }
function fit(w, h, ex, ey, pad) { const sc = Math.min((w - 2 * pad) / ex, (h - 2 * pad - 18) / ey); return { sc, ox: (w - ex * sc) / 2, oy: (h + 18 + ey * sc) / 2 }; }
function seg(g, a, b, col, lw, dash) { g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]); }
function label(g, txt, x, y, col, align) { g.fillStyle = col || COL.text; g.font = '600 12px Inter, sans-serif'; g.textAlign = align || 'left'; g.fillText(txt, x, y); }
function legend(g, w, items) { let x = 10; g.font = '12px Inter, sans-serif'; g.textAlign = 'left'; for (const [c, t] of items) { g.fillStyle = c; g.fillRect(x, 10, 14, 4); g.fillStyle = COL.mute; g.fillText(t, x + 18, 16); x += 26 + g.measureText(t).width; } }
const mm = id => (parseFloat($(id).value) || 0) / 1000;

// ---------- 3D view ----------
const v3 = { yaw: -0.9, pitch: 0.45, dist: innerWidth < 500 ? 1.85 : 1.4 };
function members3D(P, R, Ly) {
  const a = P.alpha * DEG, out = [];
  for (const y of Ly.ys.map(L.yAt)) out.push([[0, y, 0], [0, y, P.he], 'frame'], [[0, y, P.he], [P.B / 2, y, R.hr], 'frame'], [[P.B / 2, y, R.hr], [P.B, y, P.he], 'frame'], [[P.B, y, P.he], [P.B, y, 0], 'frame']);
  for (const s of Ly.ss) { const x = s * Math.cos(a), z = P.he + s * Math.sin(a); out.push([[x, 0, z], [x, P.L, z], 'purlin']); if (P.B - x > x + 1e-6) out.push([[P.B - x, 0, z], [P.B - x, P.L, z], 'purlin']); }
  for (const [w, x] of [['x0', 0], ['xB', P.B]]) for (const z of Ly.zs[w]) out.push([[x, 0, z], [x, P.L, z], 'girt']);
  // X-bracing: roof and side walls in the same bays, end walls each alone
  for (const j of WCFG.picked('brS', Ly.ys.length - 1)) {
    const y0 = L.yAt(Ly.ys[j - 1]), y1 = L.yAt(Ly.ys[j]), rp = L.bracingLines(Ly, j).map(x => [x, T.roofZ(x)]);
    for (const x of [0, P.B]) out.push([[x, y0, 0], [x, y1, P.he], 'brace'], [[x, y1, 0], [x, y0, P.he], 'brace']);
    for (let i = 1; i < rp.length; i++) { const [xa, za] = rp[i - 1], [xb, zb] = rp[i]; out.push([[xa, y0, za], [xb, y1, zb], 'brace'], [[xa, y1, za], [xb, y0, zb], 'brace']); }
  }
  for (const [w, id, y] of [['y0', 'brL', L.wcolY('y0')], ['yL', 'brR', L.wcolY('yL')]]) { const X = Ly.xw(w); for (const j of WCFG.picked(id, X.length - 1)) { const a = X[j - 1], b = X[j]; out.push([[a, y, 0], [b, y, T.roofZ(b)], 'brace'], [[b, y, 0], [a, y, T.roofZ(a)], 'brace']); } }
  for (const q of L.windPurlins(Ly)) { const y = L.wcolY(q.wall), z = T.roofZ(q.x); out.push([[q.x, y, 0], [q.x, y, z], 'wcol'], [[q.x, q.y0, z], [q.x, q.y1, z], 'windp']); }
  for (const y of [0, P.L]) {
    for (const z of Ly.zg[y ? 'yL' : 'y0']) { const xr = z <= P.he ? 0 : (z - P.he) / (R.hr - P.he) * P.B / 2; out.push([[xr, y, z], [P.B - xr, y, z], 'girt']); }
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
  for (const w of ['x0', 'xB', 'y0', 'yL']) { // concrete or block parts
    const top = w[0] === 'x' ? P.he : R.hr, hb = Math.min(WCFG.wall(w).h, top); if (!hb) continue;
    const xr = hb <= P.he ? 0 : (hb - P.he) / (R.hr - P.he) * P.B / 2, y = w === 'yL' ? P.L : 0, x = w === 'xB' ? P.B : 0;
    const q = w[0] === 'x' ? [[x, 0, 0], [x, P.L, 0], [x, P.L, hb], [x, 0, hb]] : hb <= P.he ? [[0, y, 0], [P.B, y, 0], [P.B, y, hb], [0, y, hb]] : [[0, y, 0], [P.B, y, 0], [P.B, y, P.he], [P.B - xr, y, hb], [xr, y, hb], [0, y, P.he]];
    g.beginPath(); q.map(proj).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = 'rgba(163,148,130,.6)'; g.fill();
  }
  for (const [a, b, t] of members3D(P, R, Ly)) seg(g, proj(a), proj(b), COL[t], t === 'frame' ? 2.5 : t === 'wcol' || t === 'windp' ? 2 : 1.2);
  for (const f of T.faces()) { const pts = f.poly.map(proj); g.strokeStyle = 'rgba(227,244,249,.5)'; g.lineWidth = 1; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.stroke(); }
  L.bubbles(g, Ly.ys.map((y, i) => [...proj([-size * 0.05, y, 0]).slice(0, 2), i + 1])); L.bubbles(g, L.gridX(Ly).map((x, i) => [...proj([x, -size * 0.05, 0]).slice(0, 2), L.letter(i)]));
  legend(g, w, [[COL.frame, 'Frames'], [COL.purlin, 'Purlins'], [COL.girt, 'Girts'], [COL.wcol, 'Wind columns'], [COL.windp, 'Wind purlins'], [COL.brace, 'X-bracing']]);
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

// ---------- roof plan: grid 1, 2, 3 to the right, A, B, C downwards (side wall left at the top) ----------
// The compass direction each wall faces, once the building is placed on the Site page.
const faces = d => { const S = window.SITE; return S && S.site && S.site.lat != null ? ` (${S.comp(S.bearing(d))})` : ''; };
function drawPlan(P, R, Ly) {
  const cv = $('gvPlan'); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv), a = P.alpha * DEG, sc = Math.min((w - 108) / P.L, (h - 112) / P.B), ox = (w - P.L * sc) / 2 + 10, oy = (h - P.B * sc) / 2 + 8;
  const X = y => ox + y * sc, Y = x => oy + x * sc, gx = L.gridX(Ly);
  for (const y of Ly.ys) seg(g, [X(y), Y(0) - 12], [X(y), Y(0)], COL.mute, 1);
  for (const x of gx) seg(g, [X(0) - 12, Y(x)], [X(0), Y(x)], COL.mute, 1);
  g.fillStyle = COL.skin; g.fillRect(X(0), Y(0), P.L * sc, P.B * sc);
  for (const s of Ly.ss) { const x = s * Math.cos(a); seg(g, [X(0), Y(x)], [X(P.L), Y(x)], COL.purlin, 1); seg(g, [X(0), Y(P.B - x)], [X(P.L), Y(P.B - x)], COL.purlin, 1); }
  seg(g, [X(0), Y(P.B / 2)], [X(P.L), Y(P.B / 2)], COL.edge, 1.5, [6, 4]);
  for (const y of Ly.ys.map(L.yAt)) seg(g, [X(y), Y(0)], [X(y), Y(P.B)], COL.frame, 2.5);
  for (const q of L.windPurlins(Ly)) seg(g, [X(q.y0), Y(q.x)], [X(q.y1), Y(q.x)], COL.windp, 2);
  for (let j = 1, n = WCFG.sag('roof'); j < Ly.ys.length; j++) { const a0 = L.yAt(Ly.ys[j - 1]); for (const d of WCFG.even(n, L.yAt(Ly.ys[j]) - a0)) seg(g, [X(a0 + d), Y(0)], [X(a0 + d), Y(P.B)], COL.sag, 1.3, [3, 3]); }
  for (const j of WCFG.picked('brS', Ly.ys.length - 1)) for (let i = 1, rp = L.bracingLines(Ly, j); i < rp.length; i++) { const l = X(L.yAt(Ly.ys[j - 1])), r = X(L.yAt(Ly.ys[j])), t = Y(rp[i - 1]), b = Y(rp[i]); seg(g, [l, t], [r, b], COL.brace, 1.8); seg(g, [l, b], [r, t], COL.brace, 1.8); }
  g.fillStyle = COL.wcol; for (const q of L.windPurlins(Ly)) g.fillRect(X(q.y0) - 3, Y(q.x) - 3, 6, 6);
  g.strokeStyle = COL.edge; g.lineWidth = 1.5; g.strokeRect(X(0), Y(0), P.L * sc, P.B * sc);
  L.bubbles(g, Ly.ys.map((y, i) => [X(y), Y(0) - 18, i + 1])); L.bubbles(g, gx.map((x, i) => [X(0) - 18, Y(x), L.letter(i)]));
  const mid = Y(P.B / 2), side = (t, x, dir) => { g.save(); g.translate(x, mid); g.rotate(dir * Math.PI / 2); label(g, t, 0, 0, '#ffd1e3', 'center'); g.restore(); };
  label(g, L.WALLS.x0 + faces(0), X(P.L / 2), Y(0) - 34, '#ffd1e3', 'center'); label(g, L.WALLS.xB + faces(180), X(P.L / 2), Y(P.B) + 17, '#ffd1e3', 'center');
  side(L.WALLS.y0 + faces(90), X(0) - 34, -1); side(L.WALLS.yL + faces(270), X(P.L) + 16, 1);
  label(g, `${Ly.ys.length} frames, L = ${+P.L.toFixed(3)} m`, 10, h - 8, COL.mute); label(g, `${Ly.ss.length} purlins per slope, wind purlins red`, w - 10, h - 8, COL.purlin, 'right');
}

// ---------- side wall elevation ----------
function drawSide(P, R, Ly, wall) {
  const cv = $(wall === 'x0' ? 'gvSide' : 'gvSideR'), W = WCFG.wall(wall), hb = Math.min(W.h, P.he); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv), { sc, ox, oy } = fit(w, h, P.L, P.he, 30), X = y => ox + y * sc, Y = z => oy - z * sc;
  const dc = Math.max(1.5, mm('cd') * sc);
  g.fillStyle = COL.skin; g.fillRect(X(0), Y(P.he), P.L * sc, P.he * sc);
  if (hb) { g.fillStyle = COL.block; g.fillRect(X(0), Y(hb), P.L * sc, hb * sc); }
  for (const z of Ly.zs[wall]) seg(g, [X(0), Y(z)], [X(P.L), Y(z)], COL.girt, 1.2);
  if (hb < P.he - 0.05) for (let j = 1, n = WCFG.sag('wall'); j < Ly.ys.length; j++) { const a0 = L.yAt(Ly.ys[j - 1]); for (const d of WCFG.even(n, L.yAt(Ly.ys[j]) - a0)) seg(g, [X(a0 + d), Y(hb)], [X(a0 + d), Y(P.he)], COL.sag, 1.3, [3, 3]); }
  for (const j of WCFG.picked('brS', Ly.ys.length - 1)) { const l = X(L.yAt(Ly.ys[j - 1])), r = X(L.yAt(Ly.ys[j])); seg(g, [l, Y(0)], [r, Y(P.he)], COL.brace, 1.8); seg(g, [r, Y(0)], [l, Y(P.he)], COL.brace, 1.8); }
  g.fillStyle = COL.frame; for (const y of Ly.ys.map(L.yAt)) g.fillRect(X(y) - dc / 2, Y(P.he), dc, P.he * sc);
  g.strokeStyle = COL.edge; g.lineWidth = 1.5; g.strokeRect(X(0), Y(P.he), P.L * sc, P.he * sc);
  seg(g, [X(0) - 8, Y(0)], [X(P.L) + 8, Y(0)], COL.mute, 1);
  L.bubbles(g, Ly.ys.map((y, i) => [X(y), Y(0) + 16, i + 1]));
  label(g, `${L.WALLS[wall]}${faces(wall === 'x0' ? 0 : 180)}: ${Ly.zs[wall].length} girt levels`, 10, 18, COL.girt);
  if (hb) label(g, `${W.kind} part ${hb} m`, w - 10, 18, COL.block, 'right');
  label(g, `L = ${+P.L.toFixed(3)} m, eave ${P.he} m`, w - 10, h - 8, COL.mute, 'right');
}

// ---------- end wall elevation ----------
function drawEnd(P, R, Ly, wall) {
  const cv = $(wall === 'y0' ? 'gvEnd' : 'gvEndR'), W = WCFG.wall(wall), hb = Math.min(W.h, R.hr), cols = Ly.xw(wall); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv), { sc, ox, oy } = fit(w, h, P.B, R.hr, 34), X = x => ox + x * sc, Y = z => oy - z * sc;
  const out = [[0, 0], [0, P.he], [P.B / 2, R.hr], [P.B, P.he], [P.B, 0]];
  g.beginPath(); out.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.closePath(); g.fillStyle = COL.skin; g.fill();
  if (hb) { g.save(); g.clip(); g.fillStyle = COL.block; g.fillRect(X(0), Y(hb), P.B * sc, hb * sc); g.restore(); }
  for (const z of Ly.zg[wall]) { const xr = z <= P.he ? 0 : (z - P.he) / (R.hr - P.he) * P.B / 2; seg(g, [X(xr), Y(z)], [X(P.B - xr), Y(z)], COL.girt, 1.2); }
  const dw = Math.max(1.5, mm('wd') * sc), dc = Math.max(1.5, mm('cd') * sc);
  for (const j of WCFG.picked(wall === 'y0' ? 'brL' : 'brR', cols.length - 1)) { const l = cols[j - 1], r = cols[j]; seg(g, [X(l), Y(0)], [X(r), Y(T.roofZ(r))], COL.brace, 1.8); seg(g, [X(r), Y(0)], [X(l), Y(T.roofZ(l))], COL.brace, 1.8); }
  // rafters: simple beams from column to column, or the rigid frame behind the wind columns
  const rigid = WCFG.end(wall) === 'rigid', ca = Math.cos(P.alpha * DEG), hp = mm('pd') / ca, dr = mm('rd') / ca;
  const spans = rigid ? [[0, P.B / 2], [P.B / 2, P.B]] : L.endRafters(Ly, wall).flat().map(m => [m.A[0], m.B[0]]);
  for (const [a, b] of spans) {
    const e = rigid ? 0 : dw / sc / 2 + 1.5 / sc, l = cols.includes(a) ? a + e : a, r = cols.includes(b) ? b - e : b, z = (x, o) => Y(T.roofZ(x) - hp - o);
    g.beginPath(); g.moveTo(X(l), z(l, 0)); g.lineTo(X(r), z(r, 0)); g.lineTo(X(r), z(r, dr)); g.lineTo(X(l), z(l, dr)); g.closePath(); g.fillStyle = rigid ? 'rgba(255,138,61,.55)' : COL.frame; g.fill();
  }
  const zTop = x => T.roofZ(x) - hp - (rigid ? 0 : dr);
  g.fillStyle = COL.windp; for (const x of cols.slice(1, -1)) { const s = Math.max(5, hp * sc); g.fillRect(X(x) - s / 2, Y(T.roofZ(x) - hp) - s, s, s); }
  g.fillStyle = COL.wcol; for (const x of cols.slice(1, -1)) { const zt = zTop(x); g.fillRect(X(x) - dw / 2, Y(zt), dw, zt * sc); }
  g.fillStyle = COL.frame; g.fillRect(X(0), Y(P.he), dc, P.he * sc); g.fillRect(X(P.B) - dc, Y(P.he), dc, P.he * sc);
  g.beginPath(); out.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.closePath(); g.strokeStyle = COL.edge; g.lineWidth = 1.5; g.stroke();
  label(g, `${L.WALLS[wall]}${faces(wall === 'y0' ? 90 : 270)}: ${L.ENDC[WCFG.end(wall)]}, ${Math.max(0, cols.length - 2)} wind columns`, 10, 18, COL.wcol);
  if (hb) label(g, `${W.kind} part ${+hb.toFixed(2)} m`, w - 10, 18, COL.block, 'right');
  L.bubbles(g, cols.map(x => [X(x), Y(0) + 15, L.colName(Ly, x)]));
  label(g, `B = ${+P.B.toFixed(3)} m`, X(P.B / 2), Y(0) + 36, COL.mute, 'center');
}

// ---------- detail: section along the building through the top of a wind column, one half for each end wall ----------
function drawDetail(P, Ly) {
  const cv = $('gvDet'); if (!cv.clientWidth) return;
  const [g, w, h] = ctx(cv), hg = mm('gd'), hp = mm('pd'), dr = mm('rd'), dw = mm('wd'), bf = mm('fl');
  const wide = Math.max(L.frameIn('y0'), L.frameIn('yL')) + bf / 2 + 0.25, high = hp + dr + 0.45, sc = Math.min((w / 2 - 30) / wide, (h - 92) / high);
  const box = (x, y, bw, bh, c) => { g.fillStyle = c; g.fillRect(x, y, bw, bh); };
  ['y0', 'yL'].forEach((wall, k) => {
    const rigid = WCFG.end(wall) === 'rigid', o = k * w / 2 + (w / 2 - wide * sc) / 2, X = v => o + v * sc, top = 44, Z = v => top + v * sc, web = L.frameIn(wall), bot = Z(high);
    label(g, `${L.WALLS[wall]}: ${L.ENDC[WCFG.end(wall)]}`, (k + 0.5) * w / 2, 18, '#ffd1e3', 'center');
    seg(g, [X(0), Z(0)], [X(wide), Z(0)], COL.edge, 2); seg(g, [X(0), Z(0)], [X(0), bot], COL.edge, 2);
    box(X(0), Z(hp + 0.12), hg * sc, 0.06 * sc, COL.girt); // girt
    if (Ly.xw(wall).length < 3) { label(g, 'no wind columns', (k + 0.5) * w / 2, h / 2, COL.mute, 'center'); return; }
    box(X(hg / 2), Z(0) + 2, (wide - hg / 2) * sc, hp * sc - 2, 'rgba(255,90,90,.75)'); // wind purlin
    const zc = rigid ? hp : hp + dr;
    box(X(hg), Z(zc), dw * sc, bot - Z(zc), COL.wcol);
    const l = web - bf / 2, tf = Math.max(2, 0.018 * sc); // rafter in section
    box(X(l), Z(hp), bf * sc, tf, COL.frame); box(X(l), Z(hp + dr) - tf, bf * sc, tf, COL.frame); box(X(web) - tf / 3, Z(hp), tf / 1.5, dr * sc, COL.frame);
    if (rigid) {
      const c = hg + dw, y = Z(hp + dr) + 16; seg(g, [X(c), y - 8], [X(c), y + 6], '#ffffff', 1); seg(g, [X(l), Z(hp + dr)], [X(l), y + 6], '#ffffff', 1); seg(g, [X(c), y], [X(l), y], '#ffffff', 1.5);
      label(g, `${L.GAP * 100} cm clear`, X(l) + 5, y + 5, '#ffffff');
    }
    seg(g, [X(web), Z(hp + dr)], [X(web), bot + 8], COL.mute, 1, [3, 3]); seg(g, [X(0), bot], [X(0), bot + 8], COL.mute, 1); seg(g, [X(0), bot + 6], [X(web), bot + 6], COL.mute, 1);
    label(g, `${web.toFixed(2)} m to the frame axis`, X(0), bot + 21, COL.mute);
  });
  seg(g, [w / 2, 28], [w / 2, h - 28], 'rgba(148,182,194,.4)', 1);
  let x = 10; g.font = '12px Inter, sans-serif'; g.textAlign = 'left'; for (const [c, t] of [[COL.windp, 'Wind purlin'], [COL.wcol, 'Wind column'], [COL.frame, 'Rafter'], [COL.girt, 'Girt']]) { g.fillStyle = c; g.fillRect(x, h - 11, 14, 4); g.fillStyle = COL.mute; g.fillText(t, x + 18, h - 5); x += 26 + g.measureText(t).width; }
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
  label(g, `girt ${Math.round(hg * 1000)}, purlin ${Math.round(hp * 1000)} mm; centreline dashed`, w - 10, h - 8, COL.mute, 'right');
  label(g, `${$('base').value === 'fixed' ? 'Fixed' : 'Pinned'} bases`, X(P.B / 2), Y(0) + 15, COL.mute, 'center');
}

// ---------- draw all views ----------
let queued = false;
function draw() {
  if (queued) return; queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (T.state.page !== 'home' || !T.R) return;
    const P = T.P, R = T.R, Ly = L.layout();
    $('hBayNote').textContent = Ly.note;
    drawPlan(P, R, Ly); WCFG.chips(Ly, L.colName);
    drawSide(P, R, Ly, 'x0'); drawSide(P, R, Ly, 'xB'); drawEnd(P, R, Ly, 'y0'); drawEnd(P, R, Ly, 'yL'); drawDetail(P, Ly); drawFrame(P, R); draw3D(P, R, Ly);
  });
}
T.hooks.push(draw);
addEventListener('resize', draw);
draw();
window.GEO = { draw };
}
