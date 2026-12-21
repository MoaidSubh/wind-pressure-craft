// Member loads: frames, end wall wind columns, purlins and girts, from the Eurocode face pressures.
{
const $ = id => document.getElementById(id), T = WT;
const ls = { type: 'frame', sel: {} };
const DEG = Math.PI / 180;

// ---------- layout ----------
// Spacing lists: "6, 8*6, 6" = 6 m, then eight bays of 6 m, then 6 m. Commas, spaces or semicolons separate;
// "n*s" or "n x s" repeats s n times.
function parseList(txt) {
  const out = [], bad = [];
  for (const t of String(txt || '').replace(/[;\s]+/g, ',').split(',').filter(Boolean)) {
    const m = t.match(/^(\d+)\s*[*x×]\s*(\d*\.?\d+)$/i), v = m ? +m[2] : +t;
    if (!(v > 0) || (m && !(+m[1] > 0))) { bad.push(t); continue; }
    for (let i = 0; i < (m ? +m[1] : 1); i++) out.push(v);
  }
  return { vals: out, bad };
}
const sum = a => a.reduce((s, v) => s + v, 0);
const cum = a => { const o = [0]; a.forEach(v => o.push(o[o.length - 1] + v)); return o; };
// positions from a spacing list that fills a length: the last spacing repeats, the final gap ends at the length
function fill(list, len) {
  const o = [0]; let i = 0;
  while (o[o.length - 1] < len - 1e-6 && o.length < 500) { o.push(o[o.length - 1] + list[Math.min(i, list.length - 1)]); i++; }
  o.pop(); if (len - o[o.length - 1] < 0.05 && o.length > 1) o.pop(); o.push(len); return o;
}
// Width and length come from the bay lists: write them into the building inputs (all pages follow them).
function dims() {
  const f = parseList($('bays').value).vals, w = parseList($('ewF').value).vals;
  const Lc = +sum(f).toFixed(3), Bc = +sum(w).toFixed(3);
  for (const [id, v] of [['L', Lc], ['B', Bc]]) if (v > 0 && parseFloat($(id).value) !== v) { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); }
}
function layout() {
  const P = T.P, R = T.R, lists = {}, warn = [];
  for (const [id, name, def] of [['bays', 'Frame bays', '6, 8*6, 6'], ['ewF', 'Left end wall', '5*6'], ['ewB', 'Right end wall', '5*6'], ['purl', 'Roof purlins', '1.5'], ['girt', 'Side wall girts', '1.6']]) {
    const r = parseList($(id).value);
    if (r.bad.length) warn.push(`${name}: "${r.bad.join(', ')}" is not a spacing.`);
    lists[id] = r.vals.length ? r.vals : parseList(def).vals;
  }
  const ys = cum(lists.bays), xs = cum(lists.ewF);
  let xsB = cum(lists.ewB);
  const sB = xsB[xsB.length - 1];
  if (Math.abs(sB - P.B) > 0.001) { warn.push(`Right end wall adds up to ${+sB.toFixed(3)} m but the width is ${P.B} m (from the left end wall). Make them equal; until then the right end wall is stretched to fit.`); xsB = xsB.map(x => x * P.B / sB); }
  const Ls = (P.B / 2) / Math.cos(P.alpha * DEG), ss = fill(lists.purl, Ls);
  const zs = fill(lists.girt, P.he).slice(1);
  // gable girts: the side wall levels, then the last spacing continues up into the gable
  const zg = zs.slice(), gl = lists.girt[lists.girt.length - 1];
  for (let z = P.he + gl; z < R.hr - 0.05; z += gl) zg.push(z);
  const gstep = zs.length ? zs[0] : P.he;
  const fmtL = a => a.length > 1 && a.every(v => Math.abs(v - a[0]) < 1e-6) ? `${a.length} × ${+a[0].toFixed(3)} m` : a.map(v => +v.toFixed(3)).join(', ') + ' m';
  const note = `${ys.length} frames, ${ys.length - 1} bays (${fmtL(lists.bays)}): length L = ${+P.L.toFixed(3)} m. Left end wall ${xs.length - 2} wind columns (${fmtL(lists.ewF)}): width B = ${+P.B.toFixed(3)} m. Right end wall ${xsB.length - 2} wind columns. ${ss.length} purlins per slope over ${Ls.toFixed(3)} m. ${zs.length} girt levels on the long walls, ${zg.length} on the end walls.`;
  const xw = wall => wall === 'yL' ? xsB : xs;
  return { ys, xs, xsB, xw, ss, Ls, zs, zg, note: warn.length ? warn.join(' ') + ' ' + note : note, warn, gstep, lists };
}

// ---------- integration over tributary strips ----------
function inFace(f, p) {
  const P = T.P, e = 1e-6;
  if (f === 'x0' || f === 'xB') return p[1] >= -e && p[1] <= P.L + e && p[2] >= -e && p[2] <= P.he + e;
  if (f === 'y0' || f === 'yL') return p[0] >= -e && p[0] <= P.B + e && p[2] >= -e && p[2] <= T.roofZ(Math.min(P.B, Math.max(0, p[0]))) + e;
  if (f === 'r1') return p[0] >= -e && p[0] <= P.B / 2 + e && p[1] >= -e && p[1] <= P.L + e;
  return p[0] >= P.B / 2 - e && p[0] <= P.B + e && p[1] >= -e && p[1] <= P.L + e;
}
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
function integrate(m, N = 240, M = 120) {
  const cpi = T.P.cpi, out = [];
  const d = [m.B[0] - m.A[0], m.B[1] - m.A[1], m.B[2] - m.A[2]];
  const width = m.tb - m.ta, ds = width / M;
  for (let i = 0; i < N; i++) {
    const p = add(m.A, d, (i + 0.5) / N); let q = 0; const zs = new Set();
    for (let j = 0; j < M; j++) {
      const pt = add(p, m.td, m.ta + (j + 0.5) * ds);
      if (!inFace(m.face, pt)) continue;
      const z = T.zoneAt(m.face, pt); zs.add(z); q += T.R.net(z, cpi) * ds;
    }
    out.push({ t: (i + 0.5) / N, q, zones: [...zs].sort().join('/') || '–' });
  }
  // compress into parts: same zones, and load within 3% of the peak of the first sample in the part
  const tol = 0.03 * Math.max(...out.map(o => Math.abs(o.q)), 1e-9), parts = [];
  for (let i = 0; i < N; i++) {
    const o = out[i], last = parts[parts.length - 1];
    if (last && last.zones === o.zones && Math.abs(o.q - last.q0) <= tol) { last.t1 = (i + 1) / N; last.q1 = o.q; last.sum += o.q; last.n++; }
    else parts.push({ zones: o.zones, q0: o.q, q1: o.q, sum: o.q, n: 1, t0: i / N, t1: (i + 1) / N, m });
  }
  // a tapering strip (top of a wind column, gable girt) becomes one varying part
  const merged = [];
  for (const p of parts) {
    const last = merged[merged.length - 1];
    if (last && last.zones === p.zones && p.n < N * 0.05 && last.n < N * 0.05 && Math.sign(p.q0) === Math.sign(last.q1)) { last.t1 = p.t1; last.q1 = p.q1; last.sum += p.sum; last.n += p.n; }
    else merged.push(p);
  }
  merged.forEach(p => { p.q = p.sum / p.n; p.vary = Math.abs(p.q1 - p.q0) > tol; });
  const parts2 = merged;
  return { samples: out, parts: parts2 };
}
function beamStats(samples, L) {
  const N = samples.length, dx = L / N; let W = 0, Ma = 0;
  samples.forEach((s, i) => { const x = (i + 0.5) * dx; W += s.q * dx; Ma += s.q * dx * (L - x); });
  const RA = Ma / L, RB = W - RA; let V = RA, M = 0, Mmax = 0, xm = 0;
  samples.forEach((s, i) => { M += (V - s.q * dx / 2) * dx; V -= s.q * dx; if (Math.abs(M) > Math.abs(Mmax)) { Mmax = M; xm = (i + 1) * dx; } });
  return { W, RA, RB, Mmax, xm };
}

// ---------- member definitions ----------
function members(Ly) {
  const P = T.P, R = T.R, a = P.alpha * DEG, sel = ls.sel, out = { list: [], view: 'roof', strips: [] };
  const trib = (arr, i) => [i > 0 ? -(arr[i] - arr[i - 1]) / 2 : 0, i < arr.length - 1 ? (arr[i + 1] - arr[i]) / 2 : 0];
  if (ls.type === 'frame') {
    const i = clampSel('frame', Ly.ys.length), yf = Ly.ys[i], [ta, tb] = trib(Ly.ys, i), td = [0, 1, 0];
    out.list = [
      { name: 'Left column', face: 'x0', A: [0, yf, 0], B: [0, yf, P.he], td, ta, tb, len: P.he },
      { name: 'Left rafter', face: 'r1', A: [0, yf, P.he], B: [P.B / 2, yf, R.hr], td, ta, tb, len: P.B / 2 / Math.cos(a) },
      { name: 'Right rafter', face: 'r2', A: [P.B / 2, yf, R.hr], B: [P.B, yf, P.he], td, ta, tb, len: P.B / 2 / Math.cos(a) },
      { name: 'Right column', face: 'xB', A: [P.B, yf, P.he], B: [P.B, yf, 0], td, ta, tb, len: P.he }
    ];
    out.title = `Frame ${i + 1} at y = ${yf.toFixed(2)} m, tributary width ${(tb - ta).toFixed(3)} m`;
    out.note = i === 0 || i === Ly.ys.length - 1 ? 'End frame: the gable wall itself is carried by the wind columns and gable girts.' : '';
  } else if (ls.type === 'wcol') {
    const wall = sel.wall || 'y0', yw = wall === 'y0' ? 0 : P.L, X = Ly.xw(wall), cols = X.slice(1, -1);
    if (!cols.length) { out.title = 'No wind columns: the end wall column spacing is wider than the span.'; out.view = wall; return out; }
    const i = clampSel('col', cols.length), xc = cols[i], [ta, tb] = trib(X, i + 1);
    out.list = [{ name: 'Wind column', face: wall, A: [xc, yw, 0], B: [xc, yw, T.roofZ(xc)], td: [1, 0, 0], ta, tb, len: T.roofZ(xc) }];
    out.view = wall; out.title = `Wind column ${i + 1} on the ${wall === 'y0' ? 'left (front)' : 'right (back)'} end wall, x = ${xc.toFixed(2)} m, height ${T.roofZ(xc).toFixed(2)} m`;
  } else if (ls.type === 'purlin') {
    const slope = sel.slope || 'r1', k = clampSel('pl', Ly.ss.length), j = clampSel('bay', Ly.ys.length - 1), s = Ly.ss[k];
    const x = slope === 'r1' ? s * Math.cos(a) : P.B - s * Math.cos(a), z = P.he + s * Math.sin(a);
    const td = slope === 'r1' ? [Math.cos(a), 0, Math.sin(a)] : [-Math.cos(a), 0, Math.sin(a)], [ta, tb] = trib(Ly.ss, k);
    out.list = [{ name: 'Purlin', face: slope, A: [x, Ly.ys[j], z], B: [x, Ly.ys[j + 1], z], td, ta, tb, len: Ly.ys[j + 1] - Ly.ys[j] }];
    const nm = k === 0 ? 'eave purlin' : k === Ly.ss.length - 1 ? 'ridge purlin' : `purlin ${k + 1}`;
    out.title = `${slope === 'r1' ? 'Left' : 'Right'} slope ${nm}, ${s.toFixed(2)} m up the slope, bay ${j + 1} (span ${(Ly.ys[j + 1] - Ly.ys[j]).toFixed(2)} m), tributary ${(tb - ta).toFixed(3)} m`;
  } else {
    const wall = sel.gwall || 'x0';
    if (wall === 'x0' || wall === 'xB') {
      const k = clampSel('lvl', Ly.zs.length), j = clampSel('bay', Ly.ys.length - 1), z = Ly.zs[k], xw = wall === 'x0' ? 0 : P.B;
      const lo = k > 0 ? -(z - Ly.zs[k - 1]) / 2 : -z / 2, hi = k < Ly.zs.length - 1 ? (Ly.zs[k + 1] - z) / 2 : 0;
      out.list = [{ name: k === Ly.zs.length - 1 ? 'Eave strut' : 'Girt', face: wall, A: [xw, Ly.ys[j], z], B: [xw, Ly.ys[j + 1], z], td: [0, 0, 1], ta: lo, tb: hi, len: Ly.ys[j + 1] - Ly.ys[j] }];
      out.view = wall; out.title = `${wall === 'x0' ? 'Left' : 'Right'} long wall ${out.list[0].name.toLowerCase()} at z = ${z.toFixed(2)} m, bay ${j + 1}, tributary ${(hi - lo).toFixed(3)} m`;
      out.note = 'The bottom half of the lowest strip goes to the base; the eave strut takes the top half strip of the wall.';
    } else {
      const yw = wall === 'y0' ? 0 : P.L, X = Ly.xw(wall), k = clampSel('lvl', Ly.zg.length), j = clampSel('pan', X.length - 1), z = Ly.zg[k];
      let x0 = X[j], x1 = X[j + 1];
      // clip the girt to where the wall is taller than its level
      const top = x => T.roofZ(x) - z;
      if (top(x0) < 0 || top(x1) < 0) {
        const xr = z <= T.P.he ? null : (z - T.P.he) / (T.R.hr - T.P.he) * T.P.B / 2;
        if (xr !== null) { const lo = xr, hi = T.P.B - xr; x0 = Math.max(x0, lo); x1 = Math.min(x1, hi); }
      }
      if (x1 - x0 < 0.05) { out.title = 'This girt level does not exist in this panel (above the roof line).'; out.view = wall; return out; }
      const lo = k > 0 ? -(z - Ly.zg[k - 1]) / 2 : -z / 2, hi = k < Ly.zg.length - 1 ? (Ly.zg[k + 1] - z) / 2 : (T.R.hr - z);
      out.list = [{ name: 'Gable girt', face: wall, A: [x0, yw, z], B: [x1, yw, z], td: [0, 0, 1], ta: lo, tb: hi, len: x1 - x0 }];
      out.view = wall; out.title = `${wall === 'y0' ? 'Left (front)' : 'Right (back)'} end wall girt at z = ${z.toFixed(2)} m, panel ${j + 1} (x ${x0.toFixed(2)} to ${x1.toFixed(2)} m)`;
      out.note = 'Gable girts span between wind columns (or corner columns). The top girt takes the strip up to the roof line.';
    }
  }
  return out;
}
function clampSel(k, n) { let v = parseInt(ls.sel[k]); if (!(v >= 0 && v < n)) v = k === 'frame' || k === 'bay' || k === 'pan' ? Math.floor((n - 1) / 2) : 0; ls.sel[k] = v; return v; }

// ---------- selectors ----------
function selectors(Ly) {
  const P = T.P, opt = (arr, cur) => arr.map((t, i) => `<option value="${i}"${i == cur ? ' selected' : ''}>${t}</option>`).join('');
  const sel = ls.sel, f = (k, label, arr) => `<label>${label}<select data-k="${k}">${opt(arr, sel[k])}</select></label>`;
  const bays = Ly.ys.slice(0, -1).map((y, i) => `Bay ${i + 1} (${y.toFixed(1)}–${Ly.ys[i + 1].toFixed(1)} m)`);
  let html = '';
  if (ls.type === 'frame') { clampSel('frame', Ly.ys.length); html = f('frame', 'Frame', Ly.ys.map((y, i) => `Frame ${i + 1} (y = ${y.toFixed(2)} m)`)); }
  if (ls.type === 'wcol') { const c = Ly.xw(sel.wall || 'y0').slice(1, -1); clampSel('col', Math.max(1, c.length)); html = f('wall', 'End wall', ['Left end wall (front, y = 0)', 'Right end wall (back, y = L)']) + f('col', 'Column', c.map((x, i) => `Column ${i + 1} (x = ${x.toFixed(2)} m)`)); }
  if (ls.type === 'purlin') { clampSel('pl', Ly.ss.length); clampSel('bay', bays.length); html = f('slope', 'Roof slope', ['Left slope', 'Right slope']) + f('pl', 'Purlin line', Ly.ss.map((s, i) => `${i === 0 ? 'Eave' : i === Ly.ss.length - 1 ? 'Ridge' : 'Purlin ' + (i + 1)} (${s.toFixed(2)} m)`)) + f('bay', 'Bay', bays); }
  if (ls.type === 'girt') {
    const g = sel.gwall || 'x0', long = g === 'x0' || g === 'xB';
    const lv = long ? Ly.zs : Ly.zg; clampSel('lvl', lv.length);
    html = f('gwall', 'Wall', ['Left long wall', 'Right long wall', 'Left end wall (front)', 'Right end wall (back)']) + f('lvl', 'Girt level', lv.map((z, i) => `Level ${i + 1} (z = ${z.toFixed(2)} m)`));
    if (long) { clampSel('bay', bays.length); html += f('bay', 'Bay', bays); }
    else { const X = Ly.xw(g); clampSel('pan', X.length - 1); html += f('pan', 'Panel', X.slice(0, -1).map((x, i) => `Panel ${i + 1} (${x.toFixed(1)}–${X[i + 1].toFixed(1)} m)`)); }
  }
  $('msel').innerHTML = html;
  const map = { wall: ['y0', 'yL'], slope: ['r1', 'r2'], gwall: ['x0', 'xB', 'y0', 'yL'] };
  $('msel').querySelectorAll('select').forEach(s => {
    const k = s.dataset.k; if (map[k]) s.value = String(Math.max(0, map[k].indexOf(sel[k] || map[k][0])));
    s.onchange = () => { sel[k] = map[k] ? map[k][+s.value] : +s.value; render(); };
  });
}

// ---------- plan / elevation drawing ----------
const cv = $('cplan'), g = cv.getContext('2d');
function drawPlan(Ly, M, res) {
  const [w, h, d] = T.sizeCanvas(cv); g.setTransform(d, 0, 0, d, 0, 0);
  const P = T.P, R = T.R; g.fillStyle = '#06222e'; g.fillRect(0, 0, w, h);
  const view = M.view, roof = view === 'roof';
  const faceIds = roof ? ['r1', 'r2'] : [view];
  const map = roof ? p => [p[1], p[0]] : (view === 'x0' || view === 'xB') ? p => [p[1], p[2]] : p => [p[0], p[2]];
  const ext = roof ? [P.L, P.B] : (view === 'x0' || view === 'xB') ? [P.L, P.he] : [P.B, R.hr];
  const pad = 44, sc = Math.min((w - 2 * pad) / ext[0], (h - 2 * pad) / ext[1]), ox = (w - ext[0] * sc) / 2, oy = roof ? (h - ext[1] * sc) / 2 : h - (h - ext[1] * sc) / 2;
  const X = q => ox + q[0] * sc, Y = q => roof ? oy + q[1] * sc : oy - q[1] * sc;
  const pt = p => { const q = map(p); return [X(q), Y(q)]; };
  const poly = (pts, fill, stroke) => { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.stroke(); } };
  // zones
  const labels = [];
  for (const pc of T.pieces.filter(p => faceIds.includes(p.face))) {
    const pts = pc.poly.map(pt), wv = R.net(pc.zone, P.cpi);
    g.lineWidth = 1; poly(pts, T.rgb(T.divColor(wv / T.scale)), 'rgba(6,34,46,.6)');
    const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length, cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
    const bx = Math.max(...pts.map(q => q[0])) - Math.min(...pts.map(q => q[0])), by = Math.max(...pts.map(q => q[1])) - Math.min(...pts.map(q => q[1]));
    if (bx > 34 && by > 26) labels.push([cx, cy, pc.zone, wv]);
  }
  // clip region = faces
  g.save(); g.beginPath();
  for (const f of T.faces().filter(f => faceIds.includes(f.id))) { f.poly.map(pt).forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); }
  g.clip();
  // structure lines
  g.strokeStyle = 'rgba(6,34,46,.55)'; g.lineWidth = 1.2; g.setLineDash([]);
  const line = (a, b) => { const p = pt(a), q = pt(b); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); };
  const a = P.alpha * DEG;
  if (roof) {
    for (const y of Ly.ys) line([0, y, 0], [P.B, y, 0]);
    g.setLineDash([4, 4]);
    for (const s of Ly.ss) { const x = s * Math.cos(a); line([x, 0, 0], [x, P.L, 0]); line([P.B - x, 0, 0], [P.B - x, P.L, 0]); }
    g.setLineDash([]); g.lineWidth = 2; line([P.B / 2, 0, 0], [P.B / 2, P.L, 0]);
  } else if (view === 'x0' || view === 'xB') {
    for (const y of Ly.ys) line([0, y, 0], [0, y, P.he]);
    g.setLineDash([4, 4]); for (const z of Ly.zs) line([0, 0, z], [0, P.L, z]); g.setLineDash([]);
  } else {
    for (const x of Ly.xw(view)) line([x, 0, 0], [x, 0, T.roofZ(x)]);
    g.setLineDash([4, 4]); for (const z of Ly.zg) line([0, 0, z], [P.B, 0, z]); g.setLineDash([]);
  }
  // tributary strips and the member
  for (const m of M.list) {
    if (!(roof ? ['r1', 'r2'] : [view]).includes(m.face)) continue;
    const c = [add(m.A, m.td, m.ta), add(m.B, m.td, m.ta), add(m.B, m.td, m.tb), add(m.A, m.td, m.tb)].map(pt);
    g.lineWidth = 1.5; poly(c, 'rgba(255,46,126,.28)', '#ff2e7e');
  }
  g.restore();
  for (const m of M.list) {
    if (!(roof ? ['r1', 'r2'] : [view]).includes(m.face)) continue;
    const p = pt(m.A), q = pt(m.B); g.strokeStyle = '#ff2e7e'; g.lineWidth = 4; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
  }
  // outline and labels
  g.strokeStyle = '#e3f4f9'; g.lineWidth = 1.5;
  for (const f of T.faces().filter(f => faceIds.includes(f.id))) poly(f.poly.map(pt), null, '#e3f4f9');
  g.textAlign = 'center';
  for (const [x, y, z, wv] of labels) { g.fillStyle = 'rgba(6,34,46,.85)'; g.font = '600 13px Inter, sans-serif'; g.fillText(z, x, y - 2); g.font = '12px Inter, sans-serif'; g.fillText(T.fmt(wv), x, y + 13); }
  // axis labels and wind
  g.fillStyle = '#94b6c2'; g.font = '13px Inter, sans-serif'; g.textAlign = 'left';
  const names = { roof: 'Roof plan: length along, span across, ridge in the middle', x0: 'Left long wall elevation', xB: 'Right long wall elevation', y0: 'Left end wall elevation (front, y = 0)', yL: 'Right end wall elevation (back, y = L)' };
  g.fillText(names[view], 12, 22);
  let wind;
  const wd = P.wdir;
  if (roof) wind = { 0: '↓', 90: '→', 180: '↑', 270: '←' }[wd];
  else if (view === 'x0' || view === 'xB') wind = { 90: '→', 270: '←' }[wd] || ((wd === 0) === (view === 'x0') ? 'into the wall' : 'from behind the wall');
  else wind = { 0: '→', 180: '←' }[wd] || ((wd === 90) === (view === 'y0') ? 'into the wall' : 'from behind the wall');
  g.fillStyle = '#4fe0f5'; g.font = '600 13px Inter, sans-serif'; g.textAlign = 'right';
  g.fillText(`Wind θ = ${wd}° ${wind}`, w - 12, 22);
}

// ---------- load diagrams ----------
const fmt = T.fmt;
function diagBeam(m, res, st) {
  const W = 600, H = 260, x0 = 50, x1 = W - 50, yb = 150, L = m.len, X = t => x0 + (x1 - x0) * t;
  const maxQ = Math.max(...res.parts.map(p => Math.abs(p.q)), 0.01);
  let s = `<line x1="${x0}" y1="${yb}" x2="${x1}" y2="${yb}" stroke="currentColor" stroke-width="5"/>`;
  s += [x0, x1].map(x => `<path d="M${x},${yb + 3} l-10,16 h20 z" fill="none" stroke="currentColor" stroke-width="1.5"/>`).join('');
  for (const p of res.parts) {
    const h0 = 14 + 70 * Math.abs(p.q0) / maxQ, h1 = 14 + 70 * Math.abs(p.q1) / maxQ, hgt = Math.max(h0, h1), col = T.rgb(T.divColor(p.q / Math.max(T.scale, maxQ))), a = X(p.t0), b = X(p.t1);
    s += `<polygon points="${a},${yb - 4} ${a},${yb - 4 - h0} ${b},${yb - 4 - h1} ${b},${yb - 4}" fill="${col}" fill-opacity=".45" stroke="${col}"/>`;
    const k = Math.max(1, Math.round((b - a) / 22));
    for (let j = 0; j <= k; j++) {
      const x = a + (b - a) * j / k, top = yb - 4 - (h0 + (h1 - h0) * j / k), bot = yb - 6;
      s += p.q >= 0 ? `<line x1="${x}" y1="${top}" x2="${x}" y2="${bot}" stroke="${col}" stroke-width="1.5"/><path d="M${x},${bot} l-4,-7 h8 z" fill="${col}"/>`
                    : `<line x1="${x}" y1="${bot}" x2="${x}" y2="${top}" stroke="${col}" stroke-width="1.5"/><path d="M${x},${top} l-4,7 h8 z" fill="${col}"/>`;
    }
    if (b - a > 40) s += `<text x="${(a + b) / 2}" y="${yb - 10 - hgt}" font-size="13" text-anchor="middle" fill="currentColor">${p.vary ? fmt(p.q0) + ' → ' + fmt(p.q1) : fmt(p.q)}</text>`;
  }
  s += `<text x="${x0}" y="${yb + 40}" font-size="12" fill="currentColor">R<tspan dy="3" font-size="9">A</tspan><tspan dy="-3"> = ${fmt(st.RA)} kN</tspan></text>`;
  s += `<text x="${x1}" y="${yb + 40}" font-size="12" text-anchor="end" fill="currentColor">R<tspan dy="3" font-size="9">B</tspan><tspan dy="-3"> = ${fmt(st.RB)} kN</tspan></text>`;
  s += `<text x="${W / 2}" y="${yb + 40}" font-size="12" text-anchor="middle" fill="currentColor">L = ${L.toFixed(2)} m</text>`;
  s += `<text x="${W / 2}" y="${H - 14}" font-size="12" text-anchor="middle" fill="currentColor" fill-opacity=".7">kN/m, arrows show direction: down = towards the surface, up = away from it</text>`;
  $('diag').setAttribute('viewBox', `0 0 ${W} ${H}`); $('diag').innerHTML = s;
}
function diagFrame(M, results) {
  const P = T.P, R = T.R, W = 600, H = 300, pad = 90;
  const sc = Math.min((W - 2 * pad) / P.B, (H - 2 * pad + 30) / R.hr), ox = (W - P.B * sc) / 2, oy = H - 40;
  const X = x => ox + x * sc, Y = z => oy - z * sc;
  const parts = results.flatMap(r => r.parts), maxQ = Math.max(...parts.map(p => Math.abs(p.q)), 0.01);
  let s = `<line x1="10" y1="${oy}" x2="${W - 10}" y2="${oy}" stroke="currentColor" stroke-opacity=".3"/>`;
  s += `<polyline fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" points="${[[0, 0], [0, P.he], [P.B / 2, R.hr], [P.B, P.he], [P.B, 0]].map(([x, z]) => X(x) + ',' + Y(z)).join(' ')}"/>`;
  const a = P.alpha * DEG;
  for (const p of parts) {
    const m = p.m, A = add(m.A, [m.B[0] - m.A[0], m.B[1] - m.A[1], m.B[2] - m.A[2]], p.t0), B = add(m.A, [m.B[0] - m.A[0], m.B[1] - m.A[1], m.B[2] - m.A[2]], p.t1);
    const ax = X(A[0]), ay = Y(A[2]), bx = X(B[0]), by = Y(B[2]);
    const [nx, ny] = m.face === 'x0' ? [-1, 0] : m.face === 'xB' ? [1, 0] : [(m.face === 'r1' ? -1 : 1) * Math.sin(a), -Math.cos(a)];
    const L = 10 + 44 * Math.abs(p.q) / maxQ, col = T.rgb(T.divColor(p.q / Math.max(T.scale, maxQ * 0.5)));
    s += `<polygon fill="${col}" fill-opacity=".35" points="${ax},${ay} ${bx},${by} ${bx + nx * L},${by + ny * L} ${ax + nx * L},${ay + ny * L}"/>`;
    const k = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 16));
    for (let j = 0; j <= k; j++) {
      const px = ax + (bx - ax) * j / k, py = ay + (by - ay) * j / k, tx = px + nx * L, ty = py + ny * L;
      const [sx, sy, ex, ey] = p.q > 0 ? [tx, ty, px, py] : [px, py, tx, ty], an = Math.atan2(ey - sy, ex - sx);
      s += `<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${col}" stroke-width="1.5"/><path d="M${ex},${ey} L${ex - 6 * Math.cos(an - .45)},${ey - 6 * Math.sin(an - .45)} L${ex - 6 * Math.cos(an + .45)},${ey - 6 * Math.sin(an + .45)}Z" fill="${col}"/>`;
    }
    if (Math.hypot(bx - ax, by - ay) > 30) s += `<text x="${(ax + bx) / 2 + nx * (L + 14)}" y="${(ay + by) / 2 + ny * (L + 14) + 4}" font-size="12" text-anchor="middle" fill="currentColor">${fmt(p.q)}</text>`;
  }
  s += `<text x="10" y="${H - 12}" font-size="12" fill="currentColor" fill-opacity=".7">${({ 0: 'Wind from the left (θ = 0°)', 180: 'Wind from the right (θ = 180°)', 90: 'Wind along the ridge, into the page (θ = 90°)', 270: 'Wind along the ridge, out of the page (θ = 270°)' })[P.wdir]} · kN/m, + towards the member's outer face</text>`;
  $('diag').setAttribute('viewBox', `0 0 ${W} ${H}`); $('diag').innerHTML = s;
}

// ---------- render ----------
function render() {
  if (!T.R) return;
  const Ly = layout(); $('bayNote').textContent = Ly.note;
  $('geoSum').textContent = `Building from the pressures page: ${T.P.B} m span, ${T.P.L} m long, ${T.P.he} m eave, ${T.P.alpha}° pitch, ridge ${T.R.hr.toFixed(2)} m.`;
  selectors(Ly);
  const M = members(Ly);
  $('mTitle').textContent = M.title || ''; $('planNote').textContent = M.note || '';
  const results = M.list.map(m => integrate(m));
  drawPlan(Ly, M, results);
  const rows = results.flatMap(r => r.parts.map(p => `<tr><td>${p.m.name}</td><td>${p.zones}</td><td>${(p.t0 * p.m.len).toFixed(2)}–${(p.t1 * p.m.len).toFixed(2)}</td><td>${p.vary ? fmt(p.q0) + ' to ' + fmt(p.q1) : fmt(p.q)}</td></tr>`));
  $('mt').tBodies[0].innerHTML = rows.join('');
  allCases(Ly);
  if (!M.list.length) { $('diag').innerHTML = ''; $('mStats').innerHTML = ''; return; }
  const stat = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`;
  if (ls.type === 'frame') {
    diagFrame(M, results);
    const pk = r => r.parts.reduce((e, p) => Math.abs(p.q) > Math.abs(e) ? p.q : e, 0);
    const up = Math.min(...results[1].parts.map(p => p.q), ...results[2].parts.map(p => p.q));
    $('mStats').innerHTML = stat('Left column, peak', fmt(pk(results[0])) + ' kN/m') + stat('Rafters, worst uplift', fmt(up) + ' kN/m') + stat('Right column, peak', fmt(pk(results[3])) + ' kN/m');
  } else {
    const m = M.list[0], r = results[0], st = beamStats(r.samples, m.len);
    diagBeam(m, r, st);
    $('mStats').innerHTML = stat('Total force', fmt(st.W) + ' kN') + stat('Reactions', `${fmt(st.RA)} / ${fmt(st.RB)} kN`) + stat('Max moment', `${fmt(st.Mmax)} kNm`) + stat('at', `${st.xm.toFixed(2)} m`);
  }
}
function allCases(Ly) {
  const combos = [], flat = T.P.alpha < 5;
  for (const d of [0, 90, 180, 270]) for (const rc of ['neg', 'pos']) for (const cpi of [0.2, -0.3]) {
    if (d % 180 === 90 && !flat && rc === 'pos') continue; // Table 7.4b has one set of values
    combos.push([d, rc, cpi]);
  }
  const frame = ls.type === 'frame', rows = combos.map(([d, rc, cpi]) => T.withCase(d, rc, cpi, () => {
    const M = members(Ly); if (!M.list.length) return null;
    const res = M.list.map(m => integrate(m, 120, 60));
    const ext = r => r.samples.reduce((e, s) => Math.abs(s.q) > Math.abs(e) ? s.q : e, 0);
    const vals = frame ? res.map(ext) : (() => { const r = res[0], q = r.samples.map(s => s.q), st = beamStats(r.samples, M.list[0].len); return [Math.max(...q), Math.min(...q), st.RA, st.RB, st.Mmax]; })();
    const rcl = d % 180 === 90 && !flat ? '–' : rc === 'neg' ? 'suction' : 'pressure';
    return { d, rc, cpi, label: [`${d}°`, rcl, (cpi > 0 ? '+' : '−') + Math.abs(cpi)], vals };
  })).filter(Boolean);
  if (!rows.length) { $('allc').tHead.innerHTML = ''; $('allc').tBodies[0].innerHTML = ''; return; }
  const heads = frame ? ['Left column', 'Left rafter', 'Right rafter', 'Right column'].map(s => s + ' kN/m') : ['Max + kN/m', 'Max − kN/m', 'R<sub>A</sub> kN', 'R<sub>B</sub> kN', 'M<sub>max</sub> kNm'];
  $('allc').tHead.innerHTML = `<tr><th>Wind</th><th>Roof case</th><th>c<sub>pi</sub></th>${heads.map(h => `<th>${h}</th>`).join('')}</tr>`;
  const nC = rows[0].vals.length, hi = [], lo = [];
  for (let c = 0; c < nC; c++) { const col = rows.map(r => r.vals[c]); hi[c] = Math.max(...col); lo[c] = Math.min(...col); }
  const cur = T.state;
  $('allc').tBodies[0].innerHTML = rows.map((r, i) => {
    const on = r.d === cur.dir && r.cpi === cur.cpi && (r.rc === cur.roofCase || r.label[1] === '–');
    return `<tr data-i="${i}"${on ? ' class="gov" aria-current="true"' : ''}>${r.label.map(s => `<td>${s}</td>`).join('')}${r.vals.map((v, c) => `<td class="${v === hi[c] && v > 0 || v === lo[c] && v < 0 ? 'g' : ''}">${fmt(v)}</td>`).join('')}</tr>`;
  }).join('');
  $('allc').tBodies[0].querySelectorAll('tr').forEach(tr => tr.onclick = () => {
    const r = rows[+tr.dataset.i];
    document.querySelector(`.page.on [data-dir="${r.d}"]`).click();
    if (r.label[1] !== '–') document.querySelector(`.page.on [data-rc="${r.rc}"]`).click();
    document.querySelector(`.page.on [data-cpi="${r.cpi}"]`).click();
  });
}
document.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { ls.type = b.dataset.mt; document.querySelectorAll('[data-mt]').forEach(x => x.setAttribute('aria-pressed', x === b)); render(); });
$('lform').addEventListener('input', () => { dims(); render(); }); $('lform').addEventListener('submit', e => e.preventDefault());
addEventListener('resize', () => T.state.page === 'loads' && render());
T.hooks.push(() => { if (T.state.page === 'loads') render(); });
window.LD = { layout, members, integrate, beamStats, ls, render, dims, parseList };
render();
}
