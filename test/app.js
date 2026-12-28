{
const $ = id => document.getElementById(id);
const APP_VERSION = '1.5.0-test';
const state = { catDir: { 0: '', 90: '', 180: '', 270: '' }, dir: 0, roofCase: 'neg', cpi: 0.2, field: 'speed', yaw: -0.9, pitch: 0.5, dist: innerWidth < 500 ? 2.2 : 1.55, view: 'v3d', page: 'home' };
let P, R, pieces = [];

const fmt = (x, d = 2) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
function readParams() {
  const n = id => parseFloat($(id).value) || 0;
  const p = { B: n('B'), L: n('L'), he: n('he'), alpha: n('alpha'), vb0: n('vb0'), cdir: n('cdir') || 1, cseason: n('cseason') || 1, cat: state.catDir[state.dir] || ($('scat') && $('scat').value) || $('cat').value, dir: state.dir % 180, wdir: state.dir, roofCase: state.roofCase, cpi: state.cpi };
  p.B = Math.max(p.B, 3); p.L = Math.max(p.L, 3); p.he = Math.max(p.he, 1); p.alpha = Math.min(Math.max(p.alpha, 0), 60);
  return p;
}

// ---------- colour ----------
function divColor(t) { // t in [-1,1], negative suction blue, positive pressure red
  t = Math.max(-1, Math.min(1, t));
  const stops = [[-1, [47, 107, 255]], [-0.5, [143, 211, 255]], [0, [244, 247, 248]], [0.5, [255, 176, 138]], [1, [255, 46, 62]]];
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (t - a) / (b - a);
    return ca.map((c, j) => Math.round(c + k * (cb[j] - c)));
  }
  return stops[4][1];
}
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
let scaleKPa = 1.5;

// ---------- geometry and zones ----------
function clip(poly, f, lo, hi) {
  const cut = (pts, inside, edge) => {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) { const fa = f(a), fb = f(b), t = (edge - fa) / (fb - fa); out.push(a.map((v, j) => v + t * (b[j] - v))); }
    }
    return out;
  };
  let p = cut(poly, q => f(q) >= lo - 1e-9, lo);
  if (p.length) p = cut(p, q => f(q) <= hi + 1e-9, hi);
  return p;
}
function roofZ(x) { return P.he + (R.hr - P.he) * (1 - Math.abs(x - P.B / 2) / (P.B / 2)); }
function faces() {
  const { B, L, he } = P, hr = R.hr;
  return [
    { id: 'x0', poly: [[0, 0, 0], [0, L, 0], [0, L, he], [0, 0, he]], n: [-1, 0, 0] },
    { id: 'xB', poly: [[B, 0, 0], [B, 0, he], [B, L, he], [B, L, 0]], n: [1, 0, 0] },
    { id: 'y0', poly: [[0, 0, 0], [0, 0, he], [B / 2, 0, hr], [B, 0, he], [B, 0, 0]], n: [0, -1, 0] },
    { id: 'yL', poly: [[0, L, 0], [B, L, 0], [B, L, he], [B / 2, L, hr], [0, L, he]], n: [0, 1, 0] },
    { id: 'r1', poly: [[0, 0, he], [0, L, he], [B / 2, L, hr], [B / 2, 0, hr]], n: [-Math.sin(P.alpha * Math.PI / 180), 0, Math.cos(P.alpha * Math.PI / 180)], roof: true },
    { id: 'r2', poly: [[B, 0, he], [B / 2, 0, hr], [B / 2, L, hr], [B, L, he]], n: [Math.sin(P.alpha * Math.PI / 180), 0, Math.cos(P.alpha * Math.PI / 180)], roof: true }
  ];
}
const U = q => ({ 0: q[0], 90: q[1], 180: P.B - q[0], 270: P.L - q[1] })[state.dir];
const V = q => state.dir % 180 === 0 ? q[1] : q[0];
function faceRole(id) {
  if (id[0] === 'r') return 'roof';
  const [ww, lw] = ({ 0: ['x0', 'xB'], 180: ['xB', 'x0'], 90: ['y0', 'yL'], 270: ['yL', 'y0'] })[state.dir];
  return id === ww ? 'D' : id === lw ? 'E' : 'side';
}
// 3D polygon area; clipping a zone that ends exactly at the ridge leaves a zero-area sliver on the other slope
function polyArea(p) { let x = 0, y = 0, z = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; x += a[1] * b[2] - a[2] * b[1]; y += a[2] * b[0] - a[0] * b[2]; z += a[0] * b[1] - a[1] * b[0]; } return Math.hypot(x, y, z) / 2; }
function buildPieces() {
  pieces = [];
  for (const f of faces()) {
    const role = faceRole(f.id);
    if (role === 'D' || role === 'E') pieces.push({ poly: f.poly, zone: role, n: f.n, face: f.id });
    else if (role === 'side') for (const [z, a, b] of R.wallSide) { const p = clip(f.poly, U, a, b); if (p.length > 2) pieces.push({ poly: p, zone: z, n: f.n, face: f.id }); }
    else for (const [z, u0, u1, v0, v1] of R.roofZones) {
      let p = clip(f.poly, U, u0, u1); if (p.length > 2) p = clip(p, V, v0, v1);
      if (p.length > 2) pieces.push({ poly: p, zone: z, n: f.n, face: f.id });
    }
  }
  const tiny = 1e-4 * P.B * P.L; pieces = pieces.filter(p => polyArea(p.poly) > tiny);
}
function zoneAt(faceId, q) {
  const role = faceRole(faceId);
  if (role === 'D' || role === 'E') return role;
  const u = U(q), v = V(q);
  if (role === 'side') { for (const [z, a, b] of R.wallSide) if (u >= a - 1e-6 && u <= b + 1e-6) return z; return 'C'; }
  for (const [z, u0, u1, v0, v1] of R.roofZones) if (u >= u0 - 1e-6 && u <= u1 + 1e-6 && v >= v0 - 1e-6 && v <= v1 + 1e-6) return z;
  return 'I';
}

// ---------- 3D view (own renderer: the building is convex, so back-face culling is enough) ----------
const c3 = $('c3d'), g3 = c3.getContext('2d');
function sizeCanvas(c) { const d = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } return [w, h, d]; }
function draw3D() {
  const [w, h, d] = sizeCanvas(c3); g3.setTransform(d, 0, 0, d, 0, 0);
  const night = true;
  g3.fillStyle = '#06222e'; g3.fillRect(0, 0, w, h);
  const size = Math.max(P.B, P.L, R.hr * 2), cx = P.B / 2, cy = P.L / 2, cz = R.hr * 0.4;
  const cyw = Math.cos(state.yaw), syw = Math.sin(state.yaw), cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
  const camD = size * state.dist, foc = Math.min(w, h) * 1.25;
  const cam = [cx + camD * cp * syw, cy - camD * cp * cyw, cz + camD * sp];
  const proj = q => {
    let x = q[0] - cx, y = q[1] - cy, z = q[2] - cz;
    const x1 = x * cyw + y * syw, y1 = -x * syw + y * cyw; // rotate about z
    const y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp;     // tilt
    const depth = camD + y2;
    return [w / 2 + foc * x1 / depth, h * 0.6 - foc * z2 / depth, depth];
  };
  // ground grid
  g3.strokeStyle = 'rgba(79,224,245,.13)'; g3.lineWidth = 1;
  const G = size * 1.4, st = size / 10;
  for (let k = -G; k <= G + 1e-6; k += st) {
    let a = proj([cx + k, cy - G, 0]), b = proj([cx + k, cy + G, 0]); g3.beginPath(); g3.moveTo(a[0], a[1]); g3.lineTo(b[0], b[1]); g3.stroke();
    a = proj([cx - G, cy + k, 0]); b = proj([cx + G, cy + k, 0]); g3.beginPath(); g3.moveTo(a[0], a[1]); g3.lineTo(b[0], b[1]); g3.stroke();
  }
  // wind streaks (decorative, show the direction)
  const t = performance.now() / 1000, wd = ({ 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] })[state.dir], along0 = state.dir % 180 === 0;
  g3.strokeStyle = 'rgba(79,224,245,.55)'; g3.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const off = (i - 4) / 4 * (along0 ? P.L : P.B) * 0.6, z = R.hr * (0.25 + (i % 3) * 0.35);
    const ph = ((t * 0.25 + i * 0.13) % 1) * size * 0.7 - size * 1.3;
    const base = along0 ? [cx + wd[0] * ph, cy + off, z] : [cx + off, cy + wd[1] * ph, z];
    const a = proj(base), b = proj([base[0] + wd[0] * size * 0.25, base[1] + wd[1] * size * 0.25, z]);
    g3.beginPath(); g3.moveTo(a[0], a[1]); g3.lineTo(b[0], b[1]); g3.stroke();
  }
  // pressure arrows push into the face, suction arrows pull away from it.
  // Every zone gets an arrow; arrows on faces turned away are drawn first so the building hides them naturally.
  const facing = p => { const c = p.poly[0]; return (cam[0] - c[0]) * p.n[0] + (cam[1] - c[1]) * p.n[1] + (cam[2] - c[2]) * p.n[2] > 0; };
  // roof zones share the same mid-length line, so each roof zone gets its own spot along its long side
  const SPOT = { F: 0.5, G: 0.5, H: 0.28, I: 0.5, J: 0.72 };
  const anchor = p => {
    const c = [0, 1, 2].map(j => p.poly.reduce((s, q) => s + q[j], 0) / p.poly.length);
    if (Math.abs(p.n[2]) < 0.3) return c;
    const xs = p.poly.map(q => q[0]), ys = p.poly.map(q => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let f = SPOT[p.zone] ?? 0.5; if (p.n[0] < -0.05 || p.n[1] < -0.05) f = 1 - f;
    const q = [c[0], c[1]];
    if (y1 - y0 >= x1 - x0) q[1] = y0 + (y1 - y0) * (0.12 + 0.76 * f); else q[0] = x0 + (x1 - x0) * (0.12 + 0.76 * f);
    return [q[0], q[1], c[2] - (p.n[0] * (q[0] - c[0]) + p.n[1] * (q[1] - c[1])) / p.n[2]];
  };
  const arrow = (p, alpha) => {
    const wv = R.net(p.zone, P.cpi), c3d = anchor(p);
    const len = (0.35 + 0.65 * Math.min(1, Math.abs(wv) / scaleKPa)) * size * 0.16;
    const c2 = proj(c3d), o2 = proj([c3d[0] + p.n[0] * len, c3d[1] + p.n[1] * len, c3d[2] + p.n[2] * len]);
    // keep a readable length on screen even when the face is seen straight on or the view is zoomed out
    let dx = o2[0] - c2[0], dy = o2[1] - c2[1], L = Math.hypot(dx, dy); const MIN = 34;
    if (L < MIN) { if (L > 0.5) { dx *= MIN / L; dy *= MIN / L; } else { dx = 0; dy = -MIN; } L = MIN; }
    const out = [c2[0] + dx, c2[1] + dy];
    const [s0, e0] = wv >= 0 ? [out, c2] : [c2, out];
    const col = wv >= 0 ? '#ff2e3e' : '#2f6bff', an = Math.atan2(e0[1] - s0[1], e0[0] - s0[0]);
    const H = Math.min(20, Math.max(13, L * 0.45)), W = H * 0.62, bx = e0[0] - H * Math.cos(an), by = e0[1] - H * Math.sin(an);
    g3.save(); g3.globalAlpha = alpha; g3.lineCap = 'round'; g3.lineJoin = 'round';
    g3.strokeStyle = '#06222e'; g3.lineWidth = 7; g3.beginPath(); g3.moveTo(s0[0], s0[1]); g3.lineTo(bx, by); g3.stroke();
    g3.strokeStyle = col; g3.lineWidth = 3.5; g3.beginPath(); g3.moveTo(s0[0], s0[1]); g3.lineTo(bx, by); g3.stroke();
    g3.beginPath(); g3.moveTo(e0[0], e0[1]);
    g3.lineTo(bx + W * Math.sin(an), by - W * Math.cos(an)); g3.lineTo(bx - W * Math.sin(an), by + W * Math.cos(an)); g3.closePath();
    g3.fillStyle = col; g3.strokeStyle = '#ffffff'; g3.lineWidth = 2; g3.fill(); g3.stroke();
    g3.restore();
    return { zone: p.zone, wv, at: out, c2 };
  };
  for (const p of pieces) if (!facing(p)) arrow(p, 0.55);
  // faces
  const vis = pieces.filter(facing);
  for (const p of vis) {
    const pts = p.poly.map(proj), wv = R.net(p.zone, P.cpi), col = divColor(wv / scaleKPa);
    const light = 0.78 + 0.22 * Math.max(0, p.n[2] * 0.6 + p.n[0] * 0.3 - p.n[1] * 0.2);
    g3.fillStyle = rgb(col.map(c => Math.min(255, c * light))); g3.strokeStyle = 'rgba(6,34,46,.55)'; g3.lineWidth = 1;
    g3.beginPath(); pts.forEach((q, i) => i ? g3.lineTo(q[0], q[1]) : g3.moveTo(q[0], q[1])); g3.closePath(); g3.fill(); g3.stroke();
  }
  // building edges
  g3.strokeStyle = '#06222e'; g3.lineWidth = 1.6;
  for (const f of faces()) { const c = f.poly[0]; if ((cam[0] - c[0]) * f.n[0] + (cam[1] - c[1]) * f.n[1] + (cam[2] - c[2]) * f.n[2] <= 0) continue; const pts = f.poly.map(proj); g3.beginPath(); pts.forEach((q, i) => i ? g3.lineTo(q[0], q[1]) : g3.moveTo(q[0], q[1])); g3.closePath(); g3.stroke(); }
  const labels = vis.map(p => arrow(p, 1));
  // zone name and value on a small dark tag at the outer end of each arrow, so they stay readable on any colour
  g3.textAlign = 'center'; g3.textBaseline = 'middle';
  const placed = [];
  for (const lb of labels) {
    const txt = `${lb.zone} ${fmt(lb.wv)}`; g3.font = '600 12px Inter, sans-serif';
    const tw = g3.measureText(txt).width + 10, th = 18;
    let dx = lb.at[0] - lb.c2[0], dy = lb.at[1] - lb.c2[1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    let x = lb.at[0] + dx * (tw / 2 + 4), y = lb.at[1] + dy * (th / 2 + 4);
    for (let k = 0; k < 6 && placed.some(r => Math.abs(r[0] - x) < (r[2] + tw) / 2 && Math.abs(r[1] - y) < th); k++) y += th;
    placed.push([x, y, tw]);
    g3.fillStyle = 'rgba(6,34,46,.85)'; g3.beginPath(); g3.roundRect ? g3.roundRect(x - tw / 2, y - th / 2, tw, th, 5) : g3.rect(x - tw / 2, y - th / 2, tw, th); g3.fill();
    g3.fillStyle = lb.wv >= 0 ? '#ffb3b9' : '#b9ccff'; g3.fillText(txt, x, y + 0.5);
  }
  g3.textBaseline = 'alphabetic';
  // wind arrow
  const wv0 = wd, st0 = [cx - wv0[0] * (size * 0.4 + P.B / 2), cy - wv0[1] * (size * 0.4 + P.L / 2), R.hr * 1.5];
  const ar = [st0, [st0[0] + wv0[0] * size * 0.15, st0[1] + wv0[1] * size * 0.15, R.hr * 1.5]];
  const [a, b] = ar.map(proj); g3.strokeStyle = '#4fe0f5'; g3.fillStyle = '#4fe0f5'; g3.lineWidth = 20; g3.lineCap = 'butt';
  g3.beginPath(); g3.moveTo(a[0], a[1]); g3.lineTo(b[0], b[1]); g3.stroke();
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]); g3.beginPath(); g3.moveTo(b[0] + 30 * Math.cos(ang), b[1] + 30 * Math.sin(ang)); g3.lineTo(b[0] + 30 * Math.cos(ang + 2.2), b[1] + 30 * Math.sin(ang + 2.2)); g3.lineTo(b[0] + 30 * Math.cos(ang - 2.2), b[1] + 30 * Math.sin(ang - 2.2)); g3.fill();
  g3.textAlign = 'left'; g3.fillStyle = '#e3f4f9'; g3.font = '600 14px Inter, sans-serif'; g3.fillText(`Wind ${(R.vb).toFixed(1)} m/s`, a[0] - 10, a[1] - 28);
}
// orbit + pinch
{
  const pts = new Map(); let pd = 0;
  c3.addEventListener('pointerdown', e => { c3.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
  c3.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const old = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { state.yaw -= (e.clientX - old[0]) * 0.008; state.pitch = Math.max(0.05, Math.min(1.45, state.pitch + (e.clientY - old[1]) * 0.006)); }
    else if (pts.size === 2) { const [p1, p2] = [...pts.values()], dd = Math.hypot(p1[0] - p2[0], p1[1] - p2[1]); if (pd) state.dist = Math.max(1.2, Math.min(5, state.dist * pd / dd)); pd = dd; }
  });
  const up = e => { pts.delete(e.pointerId); pd = 0; };
  c3.addEventListener('pointerup', up); c3.addEventListener('pointercancel', up);
  c3.addEventListener('wheel', e => { e.preventDefault(); state.dist = Math.max(1.2, Math.min(5, state.dist * (1 + e.deltaY * 0.001))); }, { passive: false });
}

// ---------- results ----------
function renderResults() {
  const rows = R.rows, all = rows.flatMap(r => [r.wPos, r.wNeg]);
  const mn = Math.min(...rows.map(r => r.w)), mx = Math.max(...rows.map(r => r.w));
  scaleKPa = Math.max(0.5, Math.ceil(Math.max(Math.abs(mn), Math.abs(mx)) * 2) / 2);
  $('lgMin').textContent = '−' + scaleKPa.toFixed(1); $('lgMax').textContent = '+' + scaleKPa.toFixed(1);
  $('kQp').textContent = (R.peak.q / 1000).toFixed(3) + ' kPa';
  $('kMin').textContent = fmt(Math.min(...all)) + ' kPa'; $('kMax').textContent = fmt(Math.max(...all)) + ' kPa';
  $('zt').tBodies[0].innerHTML = rows.map(r => `<tr><td><span class="sw" style="background:${rgb(divColor(r.w / scaleKPa))}"></span>${r.zone}</td><td>${r.where}</td><td>${fmt(r.cpe)}</td><td>${fmt(R.peak.q * r.cpe / 1000)}</td><td>${fmt(r.wPos)}</td><td>${fmt(r.wNeg)}</td></tr>`).join('');
  const k = R.peak, steps = [
    ['Basic wind velocity v<sub>b</sub> = c<sub>dir</sub>·c<sub>season</sub>·v<sub>b,0</sub>', R.vb.toFixed(2) + ' m/s'],
    ['Ridge height = reference height z<sub>e</sub> = h', R.hr.toFixed(3) + ' m'],
    ['Terrain ' + P.cat + (state.catDir[state.dir] ? ` (set for θ = ${state.dir}°)` : '') + ': z<sub>0</sub>, z<sub>min</sub>', k.z0 + ' m, ' + k.zmin + ' m'],
    ['Terrain factor k<sub>r</sub> = 0.19 (z<sub>0</sub>/0.05)<sup>0.07</sup>', k.kr.toFixed(4)],
    ['Roughness factor c<sub>r</sub>(z) = k<sub>r</sub> ln(z/z<sub>0</sub>)', k.cr.toFixed(4)],
    ['Mean velocity v<sub>m</sub> = c<sub>r</sub>·c<sub>o</sub>·v<sub>b</sub> (c<sub>o</sub> = 1)', k.vm.toFixed(2) + ' m/s'],
    ['Turbulence intensity I<sub>v</sub> = 1 / ln(z/z<sub>0</sub>)', k.Iv.toFixed(4)],
    ['Basic velocity pressure q<sub>b</sub> = ½ρv<sub>b</sub>²', (k.qb / 1000).toFixed(3) + ' kPa'],
    ['Peak velocity pressure q<sub>p</sub> = (1 + 7I<sub>v</sub>)·½ρv<sub>m</sub>²', (k.q / 1000).toFixed(3) + ' kPa'],
    ['Exposure factor c<sub>e</sub> = q<sub>p</sub>/q<sub>b</sub>', k.ce.toFixed(3)],
    ['Crosswind b, along-wind d', R.cross.toFixed(1) + ' m, ' + R.along.toFixed(1) + ' m'],
    ['e = min(b, 2h)', R.e.toFixed(3) + ' m'],
    ['h/d', R.hd.toFixed(3)],
    ['Correlation factor on D and E (7.2.2(3))', R.walls.corr.toFixed(3)],
    ['Roof table used', R.roof.flat ? 'Table 7.2 flat roof (pitch under 5°)' : state.dir % 180 === 0 ? 'Table 7.4a duopitch, wind normal to the ridge' : 'Table 7.4b duopitch, wind parallel to the ridge']
  ];
  $('steps').innerHTML = steps.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  document.querySelectorAll('[data-rc]').forEach(b => b.disabled = state.dir % 180 === 90 && !R.roof.flat);
}

// ---------- 2D wind tunnel ----------
const ct = $('ctun'), gt = ct.getContext('2d'), NX = 300, NY = 120;
const tun = new Tunnel(NX, NY), off = document.createElement('canvas'); off.width = NX; off.height = NY;
const og = off.getContext('2d'), img = og.createImageData(NX, NY);
let shapeKey = '', parts = [];
function setupTunnel() {
  const key = [state.dir % 180, P.B, P.L, P.he, P.alpha].join();
  if (key === shapeKey) return; shapeKey = key;
  if (state.dir % 180 === 0) tun.setShape((x, y) => y <= roofZ(x), P.B, R.hr);
  else tun.setShape((x, y) => y <= R.hr, P.L, R.hr);
  parts = Array.from({ length: 900 }, () => seed(Math.random() * NX));
  $('tunInfo').textContent = (state.dir % 180 === 0 ? 'Section across the span, wind on the side wall' : 'Section along the ridge, wind on the end wall') + (state.dir >= 180 ? ` (θ = ${state.dir}°, the mirror image of θ = ${state.dir - 180}°, drawn from the left)` : '');
}
function seed(x) { return [x, 1 + Math.random() * (NY - 2)]; }
function cmapSpeed(t) { t = Math.max(0, Math.min(1, t)); const s = [[0, [6, 26, 40]], [0.55, [12, 92, 120]], [0.8, [40, 180, 210]], [1, [220, 250, 255]]]; for (let i = 1; i < s.length; i++) if (t <= s[i][0]) { const k = (t - s[i - 1][0]) / (s[i][0] - s[i - 1][0]); return s[i - 1][1].map((c, j) => c + k * (s[i][1][j] - c)); } return s[3][1]; }
function drawTunnel() {
  const [w, h, d] = sizeCanvas(ct); gt.setTransform(d, 0, 0, d, 0, 0);
  const D = img.data, u0 = tun.u0;
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    const i = y * NX + x, o = ((NY - 1 - y) * NX + x) * 4;
    let c;
    if (tun.solid[i]) c = y === 0 ? [40, 60, 68] : [150, 138, 122];
    else if (x === 0 || x === NX - 1 || y === NY - 1) c = [6, 34, 46];
    else if (state.field === 'speed') c = cmapSpeed(Math.hypot(tun.ux[i], tun.uy[i]) / (u0 * 1.6));
    else if (state.field === 'vort') { const v = tun.vort(i) / (u0 * 0.2), cc = divColor(v); c = cc.map((q, j) => q * Math.min(1, Math.abs(v) * 1.5) + [6, 34, 46][j] * (1 - Math.min(1, Math.abs(v) * 1.5))); }
    else c = divColor((tun.rho[i] - 1) / 3 / (0.5 * u0 * u0) / 1.5).map(q => q * 0.85);
    D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  gt.imageSmoothingEnabled = true; gt.drawImage(off, 0, 0, w, h);
  const sx = w / NX, sy = h / NY;
  // tracer particles
  gt.strokeStyle = state.field === 'speed' ? 'rgba(227,244,249,.75)' : 'rgba(79,224,245,.8)'; gt.lineWidth = 1.2; gt.beginPath();
  for (const p of parts) {
    const xi = p[0] | 0, yi = p[1] | 0, i = yi * NX + xi;
    if (xi < 0 || xi >= NX - 1 || yi < 1 || yi >= NY - 1 || tun.solid[i]) { const s = seed(0); p[0] = s[0]; p[1] = s[1]; continue; }
    const vx = tun.ux[i] * 40, vy = tun.uy[i] * 40;
    gt.moveTo(p[0] * sx, (NY - p[1]) * sy); gt.lineTo((p[0] - vx * 2) * sx, (NY - p[1] + vy * 2) * sy);
    p[0] += vx * 0.5; p[1] += vy * 0.5;
  }
  gt.stroke();
  // indicative surface Cp
  for (let s = 0; s < tun.surface.length; s++) {
    const i = tun.surface[s], x = i % NX, y = (i / NX) | 0;
    gt.fillStyle = rgb(divColor(tun.cpAvg[s] / 1.5)); gt.beginPath(); gt.arc((x + 0.5) * sx, (NY - y - 0.5) * sy, Math.max(2, sx * 0.6), 0, 7); gt.fill();
  }
  const Re = R.vb * R.hr / 1.5e-5;
  const l1 = 'Dots on the surface: indicative Cp from the simulation', l2 = `Low Reynolds number model (real Re ≈ ${Re.toExponential(1)}). Design values come from the code.`;
  gt.font = '13px Inter, sans-serif'; const bw = Math.min(w - 20, Math.max(gt.measureText(l1).width, gt.measureText(l2).width) + 24);
  gt.fillStyle = 'rgba(6,34,46,.82)'; gt.fillRect(10, 10, bw, 50);
  gt.fillStyle = '#e3f4f9'; gt.font = '600 13px Inter, sans-serif'; gt.textAlign = 'left'; gt.fillText(l1, 22, 30);
  gt.font = '13px Inter, sans-serif'; gt.fillStyle = '#94b6c2'; gt.fillText(l2, 22, 49);
}
$('tunReset').onclick = () => { tun.reset(); };

// ---------- sketch ----------
const cs = $('csk'), gs = cs.getContext('2d'); let strokes = [], curS = null;
function drawSketch() {
  const [w, h, d] = sizeCanvas(cs); gs.setTransform(d, 0, 0, d, 0, 0);
  gs.fillStyle = '#0a2a38'; gs.fillRect(0, 0, w, h); gs.strokeStyle = 'rgba(79,224,245,.08)'; gs.lineWidth = 1;
  for (let x = 0; x < w; x += 24) { gs.beginPath(); gs.moveTo(x, 0); gs.lineTo(x, h); gs.stroke(); }
  for (let y = 0; y < h; y += 24) { gs.beginPath(); gs.moveTo(0, y); gs.lineTo(w, y); gs.stroke(); }
  gs.strokeStyle = '#c9b9a0'; gs.lineCap = 'round'; gs.lineJoin = 'round';
  for (const s of strokes) { gs.beginPath(); s.forEach((p, i) => { gs.lineWidth = 3 + 7 * p[2]; i ? gs.lineTo(p[0], p[1]) : gs.moveTo(p[0], p[1]); }); gs.stroke(); }
}
cs.addEventListener('pointerdown', e => { cs.setPointerCapture(e.pointerId); const r = cs.getBoundingClientRect(); curS = [[e.clientX - r.left, e.clientY - r.top, e.pressure || 0.5]]; strokes.push(curS); drawSketch(); });
cs.addEventListener('pointermove', e => { if (!curS) return; const r = cs.getBoundingClientRect(); for (const ev of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) curS.push([ev.clientX - r.left, ev.clientY - r.top, ev.pressure || 0.5]); drawSketch(); });
const endS = () => { curS = null; }; cs.addEventListener('pointerup', endS); cs.addEventListener('pointercancel', endS);
$('skClear').onclick = () => { strokes = []; drawSketch(); $('skMsg').textContent = 'Waiting for a sketch'; };
$('skUse').onclick = () => {
  const pts = strokes.flat();
  if (pts.length < 20) { $('skMsg').textContent = 'Draw the whole frame outline first'; return; }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys), W = maxX - minX;
  if (W < 40 || maxY - minY < 40) { $('skMsg').textContent = 'The sketch is too small, draw it larger'; return; }
  const band = W * 0.08;
  const topNear = test => Math.min(...pts.filter(p => test(p[0])).map(p => p[1]));
  const lTop = topNear(x => x < minX + band), rTop = topNear(x => x > maxX - band);
  const ridgeP = pts.find(p => p[1] === minY), m = P.B / W;
  const he = (maxY - (lTop + rTop) / 2) * m, hr = (maxY - minY) * m;
  if (hr - he < 0.05) { $('skMsg').textContent = `Read a flat roof, eave ${he.toFixed(2)} m. Pitch set to 1°.`; }
  const alpha = Math.max(1, Math.atan((hr - he) / (P.B / 2)) * 180 / Math.PI);
  $('he').value = he.toFixed(2); $('alpha').value = alpha.toFixed(1);
  const offc = Math.abs((ridgeP[0] - minX) / W - 0.5);
  $('skMsg').textContent = `Read eave ${he.toFixed(2)} m, ridge ${hr.toFixed(2)} m, pitch ${alpha.toFixed(1)}°` + (offc > 0.1 ? '. Ridge looks off-centre, treated as symmetric for now.' : '.');
  for (const id of ['he', 'alpha']) $(id).dispatchEvent(new Event('input', { bubbles: true }));
};

// ---------- wiring ----------
function update() {
  P = readParams(); $('cat').value = P.cat; $('catLbl').textContent = `Terrain category, θ = ${state.dir}°`; R = EC.calc(P); buildPieces(); renderResults(); if (state.page === 'press') draw3D();
  if (state.page === 'press' && state.view === 'vtun') setupTunnel();
  hooks.forEach(f => f());
}
const hooks = [];
for (const ev of ['input', 'change']) $('cat').addEventListener(ev, e => { e.stopPropagation(); if (state.catDir[state.dir] === $('cat').value) return; if (window.SITE) SITE.setDirCats({ [state.dir]: $('cat').value }); else { state.catDir[state.dir] = $('cat').value; update(); } });
$('form').addEventListener('input', update); $('form').addEventListener('change', update); $('form').addEventListener('submit', e => e.preventDefault());
const segSync = (attr, key, conv) => document.querySelectorAll(`[data-${attr}]`).forEach(b => b.onclick = () => {
  state[key] = conv(b.dataset[attr]); document.querySelectorAll(`[data-${attr}]`).forEach(x => x.setAttribute('aria-pressed', x.dataset[attr] === b.dataset[attr])); update();
});
segSync('dir', 'dir', Number); segSync('rc', 'roofCase', String); segSync('cpi', 'cpi', Number);
document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { state.field = b.dataset.f; document.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
function showView(v) {
  const b = document.querySelector(`[role=tab][data-v=${v}]`);
  state.view = v; document.querySelectorAll('[role=tab]').forEach(x => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === state.view));
  if (state.view === 'vtun') setupTunnel(); if (state.view === 'vsk') drawSketch(); if (state.view === 'v3d') draw3D();
}
const HASH = { v3d: 'model', vtun: 'tunnel', vsk: 'sketch' };
function showPage(pg) {
  state.page = pg;
  document.querySelectorAll('.page').forEach(s => s.classList.toggle('on', s.id === 'pg-' + pg));
  document.querySelectorAll('nav.pages a').forEach(x => x.dataset.pg === pg ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  scrollTo(0, 0); update();
}
document.querySelectorAll('[role=tab]').forEach(b => b.onclick = () => { showView(b.dataset.v); try { history.replaceState(null, '', '#' + HASH[b.dataset.v]); } catch (e) {} });
const fromHash = () => {
  const hsh = location.hash.slice(1), v = Object.keys(HASH).find(k => HASH[k] === hsh);
  if (v) { showPage('press'); showView(v); } else showPage(['loads', 'site'].includes(hsh) ? hsh : 'home');
};
addEventListener('hashchange', fromHash);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let spf = 3;
function loop() {
  if (state.page !== 'press') {}
  else if (state.view === 'v3d') { if (!reduce) draw3D(); }
  else if (state.view === 'vtun') {
    const t0 = performance.now(); for (let k = 0; k < spf; k++) tun.step();
    const dt = performance.now() - t0; spf = Math.max(1, Math.min(8, dt < 9 ? spf + 1 : dt > 16 ? spf - 1 : spf));
    drawTunnel();
  }
  requestAnimationFrame(loop);
}
addEventListener('resize', () => { if (state.view === 'v3d') draw3D(); if (state.view === 'vsk') drawSketch(); });
function withCase(dir, rc, cpi, fn) {
  const keep = [state.dir, state.roofCase, state.cpi, P, R, pieces];
  state.dir = dir; state.roofCase = rc; state.cpi = cpi; P = readParams(); R = EC.calc(P); buildPieces();
  try { return fn(); } finally { [state.dir, state.roofCase, state.cpi, P, R, pieces] = keep; }
}
window.WT = { version: APP_VERSION, update: () => update(), state, withCase, get R() { return R; }, get P() { return P; }, zoneAt, roofZ, divColor, rgb, fmt, faces, get pieces() { return pieces; }, get scale() { return scaleKPa; }, hooks, sizeCanvas, tun };
document.querySelectorAll('.appver').forEach(e => e.textContent = 'v' + APP_VERSION);
update(); fromHash(); requestAnimationFrame(loop);
}
