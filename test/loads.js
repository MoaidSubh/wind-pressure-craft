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
  for (const [id, name, def] of [['bays', 'Frame bays', '6, 8*6, 6'], ['ewF', 'End wall left', '5*6'], ['ewB', 'End wall right', '5*6'], ['purl', 'Roof purlins', '1.5'], ['girt', 'Side wall girts', '1.6']]) {
    const r = parseList($(id).value);
    if (r.bad.length) warn.push(`${name}: "${r.bad.join(', ')}" is not a spacing.`);
    lists[id] = r.vals.length ? r.vals : parseList(def).vals;
  }
  const ys = cum(lists.bays), xs = cum(lists.ewF);
  let xsB = cum(lists.ewB);
  const sB = xsB[xsB.length - 1];
  if (Math.abs(sB - P.B) > 0.001) { warn.push(`End wall right adds up to ${+sB.toFixed(3)} m but the width is ${P.B} m (from the end wall left). Make them equal; until then the end wall right is stretched to fit.`); xsB = xsB.map(x => x * P.B / sB); }
  const Ls = (P.B / 2) / Math.cos(P.alpha * DEG), ss = fill(lists.purl, Ls);
  // girt levels of each wall: they start above its concrete or block part (at the ground when there is none)
  const zs = {}, zg = {}, gl = lists.girt[lists.girt.length - 1];
  const low = h => h < P.he - 0.05 ? fill(lists.girt, P.he - h).slice(1).map(z => z + h) : [];
  for (const w of ['x0', 'xB']) zs[w] = low(WCFG.wall(w).h);
  // end walls: the last spacing continues above the eave
  for (const w of ['y0', 'yL']) { const h = WCFG.wall(w).h; zg[w] = low(h); for (let z = Math.max(P.he, h) + gl; z < R.hr - 0.05; z += gl) zg[w].push(z); }
  for (const w of ['x0', 'xB', 'y0', 'yL']) { const h = WCFG.wall(w).h, top = w[0] === 'x' ? P.he : R.hr; if (h > top + 1e-6) warn.push(`${WALLS[w]}: the ${WCFG.wall(w).kind} part (${h} m) is higher than the wall (${top.toFixed(2)} m).`); }
  const both = (a, b) => a === b ? `${a}` : `${a} and ${b}`;
  const fmtL = a => a.length > 1 && a.every(v => Math.abs(v - a[0]) < 1e-6) ? `${a.length} × ${+a[0].toFixed(3)} m` : a.map(v => +v.toFixed(3)).join(', ') + ' m';
  const note = `${ys.length} frames, ${ys.length - 1} bays (${fmtL(lists.bays)}): length L = ${+P.L.toFixed(3)} m. End wall left ${xs.length - 2} wind columns (${fmtL(lists.ewF)}): width B = ${+P.B.toFixed(3)} m. End wall right ${xsB.length - 2} wind columns. End wall left: ${ENDC[WCFG.end('y0')]}, end wall right: ${ENDC[WCFG.end('yL')]}, one additional wind purlin at each wind column. ${ss.length} purlins per slope over ${Ls.toFixed(3)} m. ${both(zs.x0.length, zs.xB.length)} girt levels on the side walls, ${both(zg.y0.length, zg.yL.length)} on the end walls.`;
  const xw = wall => wall === 'yL' ? xsB : xs;
  return { ys, xs, xsB, xw, ss, Ls, zs, zg, note: warn.length ? warn.join(' ') + ' ' + note : note, warn, lists };
}

// ---------- grid lines and wall names ----------
// Frames are numbered 1, 2, 3 … along the length; the column lines of both end walls are lettered A, B, C … from the side wall left.
const WALLS = { x0: 'Side wall left', xB: 'Side wall right', y0: 'End wall left', yL: 'End wall right' };
const letter = i => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
function gridX(Ly) { const o = []; for (const x of [...Ly.xs, ...Ly.xsB].sort((a, b) => a - b)) if (!o.length || x - o[o.length - 1] > 0.01) o.push(x); return o; }
const colName = (Ly, x) => letter(Math.max(0, gridX(Ly).findIndex(v => Math.abs(v - x) <= 0.011)));

// ---------- real spans in the end bays ----------
// The grid lines of the end walls lie on the outside of the cladding. The end frame stands inside the girts, with its web half a
// rafter flange further in, so an end bay span of purlins and girts = bay spacing - girt depth - half the flange width.
// Rigid frame condition: the wind columns stand between the girts and the end frame, with a clear gap to its flange, so the frame is
// also a wind column depth and the gap further in.
const GAP = 0.05;
const depthOf = (id, d) => { const v = parseFloat($(id).value); return (v >= 0 ? v : d) / 1000; };
const ends = () => ({ x: depthOf('gd', 200) + depthOf('cd', 500) / 2 }); // centreline of the side wall columns
const frameIn = wall => depthOf('gd', 200) + (WCFG.end(wall) === 'rigid' ? depthOf('wd', 300) + GAP : 0) + depthOf('fl', 200) / 2; // cladding to frame web
const wcolIn = () => depthOf('gd', 200) + depthOf('wd', 300) / 2; // cladding to wind column axis
const wcolY = wall => wall === 'yL' ? T.P.L - wcolIn() : wcolIn();
const yAt = y => y <= 1e-6 ? frameIn('y0') : y >= T.P.L - 1e-6 ? T.P.L - frameIn('yL') : y;
const ENDC = { post: 'post and beam', rigid: 'rigid frame' };
// Wind purlins: one additional purlin at every wind column. It takes the horizontal force of the column top to the roof bracing:
// from the end wall through the end bay, or on to the nearest braced bay.
function windPurlins(Ly) {
  const n = Ly.ys.length, br = WCFG.picked('brS', n - 1), out = [];
  const yF = Math.max(Ly.ys[1], br.length ? Ly.ys[Math.min(...br) - 1] : 0), yB = Math.min(Ly.ys[n - 2], br.length ? Ly.ys[Math.max(...br)] : Infinity);
  for (const [wall, y1] of [['y0', yF], ['yL', yB]]) for (const x of Ly.xw(wall).slice(1, -1)) out.push({ wall, x, y0: wcolY(wall), y1: yAt(y1) });
  return out;
}
// Lines across the width where the roof bracing of bay j has its nodes: the wind columns of the nearer end wall, and the ridge.
function bracingLines(Ly, j) {
  const near = (Ly.ys[j - 1] + Ly.ys[j]) / 2 <= T.P.L / 2 + 1e-6 ? Ly.xs : Ly.xsB;
  return [...near, T.P.B / 2].sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 0.05);
}
const xAt = x => x <= 1e-6 ? ends().x : x >= T.P.B - 1e-6 ? T.P.B - ends().x : x;
// span between supports; the wind force of the whole strip stays on it
const span = m => m.clen || m.len;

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
  const width = m.tb - m.ta, ds = width / M, k = m.len / span(m);
  for (let i = 0; i < N; i++) {
    const p = add(m.A, d, (i + 0.5) / N); let q = 0; const zs = new Set();
    for (let j = 0; j < M; j++) {
      const pt = add(p, m.td, m.ta + (j + 0.5) * ds);
      if (!inFace(m.face, pt) || (m.zmin && pt[2] < m.zmin)) continue; // below zmin the concrete or block wall carries its own wind
      const z = T.zoneAt(m.face, pt); zs.add(z); q += T.R.net(z, cpi) * ds * k;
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
const spanTxt = m => Math.abs(span(m) - m.len) > 1e-6 ? `grid spacing ${m.len.toFixed(2)} m, span ${span(m).toFixed(2)} m` : `span ${m.len.toFixed(2)} m`;
const endNote = m => Math.abs(span(m) - m.len) > 1e-6 ? (() => {
  const r = [m.A[1] <= 1e-6 && 'y0', m.B[1] >= T.P.L - 1e-6 && 'yL'].filter(w => w && WCFG.end(w) === 'rigid');
  return `End bay: span = grid spacing − girt depth − ${r.length ? 'wind column depth − 5 cm gap − ' : ''}half the flange width of the end frame rafter. The whole wind force of the bay stays on this span.` + (r.length ? ` The part from the end frame to the end wall (${frameIn(r[0]).toFixed(2)} m) is an overhang; the span here is without it.` : '');
})() : '';
const selfH = face => { const w = WCFG.wall(face); return w.self ? w.h : 0; };
const selfNote = fs => fs.some(selfH) ? ' The concrete or block part carries its own wind load to the ground, so the columns get no load there.' : '';
const trib = (arr, i) => [i > 0 ? -(arr[i] - arr[i - 1]) / 2 : 0, i < arr.length - 1 ? (arr[i + 1] - arr[i]) / 2 : 0];
// the end wall of frame i when it is post and beam, otherwise null
const postWall = (Ly, i) => { const w = i === 0 ? 'y0' : i === Ly.ys.length - 1 ? 'yL' : null; return w && WCFG.end(w) === 'post' ? w : null; };
// wind column k of an end wall (k counts the column lines from the side wall left, 0 is the corner)
function wcolMember(Ly, wall, k) {
  const X = Ly.xw(wall), x = X[k], y = wall === 'y0' ? 0 : T.P.L, [ta, tb] = trib(X, k);
  return { name: `Wind column ${colName(Ly, x)}`, face: wall, A: [x, y, 0], B: [x, y, T.roofZ(x)], td: [1, 0, 0], ta, tb, len: T.roofZ(x), zmin: selfH(wall) };
}
// simple rafters of a post and beam end wall: one list per span, with two pieces where a span passes the ridge
function endRafters(Ly, wall) {
  const X = Ly.xw(wall), i = wall === 'y0' ? 0 : Ly.ys.length - 1, y = Ly.ys[i], [ta, tb] = trib(Ly.ys, i), mid = T.P.B / 2, ca = Math.cos(T.P.alpha * DEG);
  const piece = (name, a, b) => ({ name, face: (a + b) / 2 < mid ? 'r1' : 'r2', A: [a, y, T.roofZ(a)], B: [b, y, T.roofZ(b)], td: [0, 1, 0], ta, tb, len: (b - a) / ca });
  return X.slice(1).map((b, k) => {
    const a = X[k], nm = `Rafter ${colName(Ly, a)}–${colName(Ly, b)}`;
    return a < mid - 0.01 && b > mid + 0.01 ? [piece(nm + ', left of the ridge', a, mid), piece(nm + ', right of the ridge', mid, b)] : [piece(nm, a, b)];
  });
}
// One simple rafter: pinned at its start, free to slide along its own line at its end. Reactions as forces on the rafter (x, z) and the largest moment.
function rafterStats(ms, N = 240, M = 120) {
  const a = T.P.alpha * DEG, out = f => [f === 'r1' ? -Math.sin(a) : Math.sin(a), Math.cos(a)], x = (p, q) => p[0] * q[1] - p[1] * q[0];
  const A = [ms[0].A[0], ms[0].A[2]], e = ms[ms.length - 1], nB = out(e.face), B = [e.B[0] - A[0], e.B[2] - A[1]], pts = [];
  for (const m of ms) { const n = out(m.face), s = integrate(m, N, M).samples, d = m.len / N; for (const { t, q } of s) pts.push({ p: [m.A[0] + (m.B[0] - m.A[0]) * t - A[0], m.A[2] + (m.B[2] - m.A[2]) * t - A[1]], f: n.map(c => -c * q * d) }); }
  const F = pts.reduce((s, o) => [s[0] + o.f[0], s[1] + o.f[1]], [0, 0]), r = -pts.reduce((s, o) => s + x(o.p, o.f), 0) / x(B, nB);
  const RB = nB.map(c => c * r), RA = [-F[0] - RB[0], -F[1] - RB[1]];
  let S = RA, C = 0, Mmax = 0;
  for (const o of pts) { const m = x(o.p, S) - C; if (Math.abs(m) > Math.abs(Mmax)) Mmax = m; S = [S[0] + o.f[0], S[1] + o.f[1]]; C += x(o.p, o.f); }
  return { RA, RB, Mmax };
}
// vertical force of the two rafters on wind column k of a post and beam end wall (+ presses the column down, − lifts it)
function topForce(Ly, wall, k) {
  const r = endRafters(Ly, wall);
  return rafterStats(r[k - 1], 120, 60).RB[1] + rafterStats(r[k], 120, 60).RA[1];
}
function members(Ly) {
  const P = T.P, R = T.R, a = P.alpha * DEG, sel = ls.sel, out = { list: [], view: 'roof', strips: [] };
  if (ls.type === 'frame' && postWall(Ly, clampSel('frame', Ly.ys.length))) {
    // post and beam end wall: corner columns, wind columns and simple rafters from column to column
    const wall = postWall(Ly, sel.frame), yf = Ly.ys[sel.frame], [ta, tb] = trib(Ly.ys, sel.frame), td = [0, 1, 0], X = Ly.xw(wall), n = X.length - 1;
    const l = colName(Ly, 0), r = colName(Ly, P.B);
    out.post = wall;
    out.list = [
      { name: `Corner column ${l}`, face: 'x0', A: [0, yf, 0], B: [0, yf, P.he], td, ta, tb, len: P.he, zmin: selfH('x0') },
      ...endRafters(Ly, wall).flat(),
      { name: `Corner column ${r}`, face: 'xB', A: [P.B, yf, P.he], B: [P.B, yf, 0], td, ta, tb, len: P.he, zmin: selfH('xB') }
    ];
    // the same columns also carry the wind on the end wall, at right angles to the drawing
    out.more = [
      { name: `Corner column ${l}, end wall wind`, face: wall, A: [0, yf, 0], B: [0, yf, P.he], td: [1, 0, 0], ta: 0, tb: X[1] / 2, len: P.he, zmin: selfH(wall) },
      ...X.slice(1, -1).map((_, i) => wcolMember(Ly, wall, i + 1)),
      { name: `Corner column ${r}, end wall wind`, face: wall, A: [P.B, yf, P.he], B: [P.B, yf, 0], td: [1, 0, 0], ta: -(P.B - X[n - 1]) / 2, tb: 0, len: P.he, zmin: selfH(wall) }
    ];
    out.title = `${WALLS[wall]} frame ${sel.frame + 1} post and beam, ${n} simple rafter${n > 1 ? "s" : ""} from column to column, tributary width ${(tb - ta).toFixed(3)} m`;
    out.note = 'Each rafter is a simple beam between two columns. The wind purlins and the roof bracing hold the column tops horizontally. In its own plane this wall needs X-bracing or another bracing.' + selfNote(['x0', 'xB', wall]);
  } else if (ls.type === 'frame') {
    const i = clampSel('frame', Ly.ys.length), yf = Ly.ys[i], [ta, tb] = trib(Ly.ys, i), td = [0, 1, 0];
    out.list = [
      { name: 'Left column', face: 'x0', A: [0, yf, 0], B: [0, yf, P.he], td, ta, tb, len: P.he, zmin: selfH('x0') },
      { name: 'Left rafter', face: 'r1', A: [0, yf, P.he], B: [P.B / 2, yf, R.hr], td, ta, tb, len: P.B / 2 / Math.cos(a) },
      { name: 'Right rafter', face: 'r2', A: [P.B / 2, yf, R.hr], B: [P.B, yf, P.he], td, ta, tb, len: P.B / 2 / Math.cos(a) },
      { name: 'Right column', face: 'xB', A: [P.B, yf, P.he], B: [P.B, yf, 0], td, ta, tb, len: P.he, zmin: selfH('xB') }
    ];
    out.title = `Frame ${i + 1} at y = ${yf.toFixed(2)} m, tributary width ${(tb - ta).toFixed(3)} m`;
    out.note = i === 0 || i === Ly.ys.length - 1 ? `End frame, rigid frame condition: the wind columns stand outside it with a clear gap of 5 cm and carry the end wall. The frame web is ${frameIn(i ? 'yL' : 'y0').toFixed(2)} m inside the end wall cladding.` : '';
    out.note += selfNote(['x0', 'xB']);
  } else if (ls.type === 'wcol') {
    const wall = sel.wall || 'y0', yw = wall === 'y0' ? 0 : P.L, X = Ly.xw(wall), cols = X.slice(1, -1);
    if (!cols.length) { out.title = 'No wind columns: the end wall column spacing is wider than the span.'; out.view = wall; return out; }
    const i = clampSel('col', cols.length), xc = cols[i];
    out.list = [wcolMember(Ly, wall, i + 1)]; out.wcol = { wall, k: i + 1 };
    out.note = (WCFG.end(wall) === 'post' ? 'Post and beam: the rafters stand on this column. The wind purlin holds its top horizontally only.' : 'Rigid frame condition: the column stands outside the end frame with a clear gap of 5 cm. Its top meets the wind purlin, which holds it horizontally only.') + ' The top reaction is the axial force in the wind purlin, which takes it to the roof bracing.' + selfNote([wall]);
    out.view = wall; out.title = `Wind column ${colName(Ly, xc)} on the ${WALLS[wall].toLowerCase()}, x = ${xc.toFixed(2)} m, height ${T.roofZ(xc).toFixed(2)} m`;
  } else if (ls.type === 'purlin') {
    const slope = sel.slope || 'r1', k = clampSel('pl', Ly.ss.length), j = clampSel('bay', Ly.ys.length - 1), s = Ly.ss[k];
    const x = slope === 'r1' ? s * Math.cos(a) : P.B - s * Math.cos(a), z = P.he + s * Math.sin(a);
    const td = slope === 'r1' ? [Math.cos(a), 0, Math.sin(a)] : [-Math.cos(a), 0, Math.sin(a)], [ta, tb] = trib(Ly.ss, k);
    out.list = [{ name: 'Purlin', face: slope, A: [x, Ly.ys[j], z], B: [x, Ly.ys[j + 1], z], td, ta, tb, len: Ly.ys[j + 1] - Ly.ys[j], clen: yAt(Ly.ys[j + 1]) - yAt(Ly.ys[j]) }];
    const nm = k === 0 ? 'eave purlin' : k === Ly.ss.length - 1 ? 'ridge purlin' : `purlin ${k + 1}`;
    out.title = `${slope === 'r1' ? 'Left' : 'Right'} slope ${nm} bay ${j + 1}–${j + 2}, ${s.toFixed(2)} m up the slope, ${spanTxt(out.list[0])}, tributary ${(tb - ta).toFixed(3)} m`;
    out.note = endNote(out.list[0]);
  } else {
    const wall = sel.gwall || 'x0';
    if (wall === 'x0' || wall === 'xB') {
      const lev = Ly.zs[wall], hb = WCFG.wall(wall).h; out.view = wall;
      if (!lev.length) { out.title = `${WALLS[wall]}: no girts, the ${WCFG.wall(wall).kind} part reaches the eave.`; return out; }
      const k = clampSel('lvl', lev.length), j = clampSel('bay', Ly.ys.length - 1), z = lev[k], xw = wall === 'x0' ? 0 : P.B;
      const lo = -(z - (k > 0 ? lev[k - 1] : hb)) / 2, hi = k < lev.length - 1 ? (lev[k + 1] - z) / 2 : 0;
      out.list = [{ name: k === lev.length - 1 ? 'Eave strut' : 'Girt', face: wall, A: [xw, Ly.ys[j], z], B: [xw, Ly.ys[j + 1], z], td: [0, 0, 1], ta: lo, tb: hi, len: Ly.ys[j + 1] - Ly.ys[j], clen: yAt(Ly.ys[j + 1]) - yAt(Ly.ys[j]) }];
      out.view = wall; out.title = `${WALLS[wall]} ${out.list[0].name.toLowerCase()} at z = ${z.toFixed(2)} m bay ${j + 1}–${j + 2}, ${spanTxt(out.list[0])}, tributary ${(hi - lo).toFixed(3)} m`;
      out.note = `The bottom half of the lowest strip goes to the ${hb ? 'top of the ' + WCFG.wall(wall).kind + ' part' : 'base'}; ` + 'the eave strut takes the top half strip of the wall. ' + endNote(out.list[0]);
    } else {
      const yw = wall === 'y0' ? 0 : P.L, X = Ly.xw(wall), lev = Ly.zg[wall], hb = WCFG.wall(wall).h; out.view = wall;
      if (!lev.length) { out.title = `${WALLS[wall]}: no girts above the ${WCFG.wall(wall).kind} part.`; return out; }
      const k = clampSel('lvl', lev.length), j = clampSel('pan', X.length - 1), z = lev[k];
      let x0 = X[j], x1 = X[j + 1];
      // clip the girt to where the wall is taller than its level
      const top = x => T.roofZ(x) - z;
      if (top(x0) < 0 || top(x1) < 0) {
        const xr = z <= T.P.he ? null : (z - T.P.he) / (T.R.hr - T.P.he) * T.P.B / 2;
        if (xr !== null) { const lo = xr, hi = T.P.B - xr; x0 = Math.max(x0, lo); x1 = Math.min(x1, hi); }
      }
      if (x1 - x0 < 0.05) { out.title = 'This girt level does not exist in this panel (above the roof line).'; out.view = wall; return out; }
      const lo = -(z - (k > 0 ? lev[k - 1] : hb)) / 2, hi = k < lev.length - 1 ? (lev[k + 1] - z) / 2 : (T.R.hr - z);
      out.list = [{ name: 'End wall girt', face: wall, A: [x0, yw, z], B: [x1, yw, z], td: [0, 0, 1], ta: lo, tb: hi, len: x1 - x0, clen: xAt(x1) - xAt(x0) }];
      out.view = wall; out.title = `${WALLS[wall]} girt at z = ${z.toFixed(2)} m panel ${colName(Ly, X[j])}–${colName(Ly, X[j + 1])}, x ${x0.toFixed(2)} to ${x1.toFixed(2)} m, span ${span(out.list[0]).toFixed(2)} m`;
      out.note = 'End wall girts span between wind columns (or corner columns). The top girt takes the strip up to the roof line.';
    }
  }
  return out;
}
function clampSel(k, n) { let v = parseInt(ls.sel[k]); if (!(v >= 0 && v < n)) v = k === 'frame' || k === 'bay' || k === 'pan' ? Math.floor((n - 1) / 2) : 0; ls.sel[k] = v; return v; }

// ---------- selectors ----------
function selectors(Ly) {
  const P = T.P, opt = (arr, cur) => arr.map((t, i) => `<option value="${i}"${i == cur ? ' selected' : ''}>${t}</option>`).join('');
  const sel = ls.sel, f = (k, label, arr) => `<label>${label}<select data-k="${k}">${opt(arr, sel[k])}</select></label>`;
  const bays = Ly.ys.slice(0, -1).map((y, i) => `Bay ${i + 1}–${i + 2} (${y.toFixed(1)}–${Ly.ys[i + 1].toFixed(1)} m)`);
  let html = '';
  if (ls.type === 'frame') { clampSel('frame', Ly.ys.length); html = f('frame', 'Frame', Ly.ys.map((y, i) => `Frame ${i + 1} (y = ${y.toFixed(2)} m${i === 0 || i === Ly.ys.length - 1 ? ', ' + ENDC[WCFG.end(i ? 'yL' : 'y0')] : ''})`)); }
  if (ls.type === 'wcol') { const c = Ly.xw(sel.wall || 'y0').slice(1, -1); clampSel('col', Math.max(1, c.length)); html = f('wall', 'End wall', ['End wall left (grid 1)', `End wall right (grid ${Ly.ys.length})`]) + f('col', 'Column', c.map((x, i) => `Column ${colName(Ly, x)} (x = ${x.toFixed(2)} m)`)); }
  if (ls.type === 'purlin') { clampSel('pl', Ly.ss.length); clampSel('bay', bays.length); html = f('slope', 'Roof slope', ['Left slope', 'Right slope']) + f('pl', 'Purlin line', Ly.ss.map((s, i) => `${i === 0 ? 'Eave' : i === Ly.ss.length - 1 ? 'Ridge' : 'Purlin ' + (i + 1)} (${s.toFixed(2)} m)`)) + f('bay', 'Bay', bays); }
  if (ls.type === 'girt') {
    const g = sel.gwall || 'x0', long = g === 'x0' || g === 'xB';
    const lv = long ? Ly.zs[g] : Ly.zg[g]; clampSel('lvl', lv.length);
    html = f('gwall', 'Wall', Object.values(WALLS)) + f('lvl', 'Girt level', lv.map((z, i) => `Level ${i + 1} (z = ${z.toFixed(2)} m)`));
    if (long) { clampSel('bay', bays.length); html += f('bay', 'Bay', bays); }
    else { const X = Ly.xw(g); clampSel('pan', X.length - 1); html += f('pan', 'Panel', X.slice(0, -1).map((x, i) => `Panel ${colName(Ly, x)}–${colName(Ly, X[i + 1])} (${x.toFixed(1)}–${X[i + 1].toFixed(1)} m)`)); }
  }
  $('msel').innerHTML = html;
  const map = { wall: ['y0', 'yL'], slope: ['r1', 'r2'], gwall: ['x0', 'xB', 'y0', 'yL'] };
  $('msel').querySelectorAll('select').forEach(s => {
    const k = s.dataset.k; if (map[k]) s.value = String(Math.max(0, map[k].indexOf(sel[k] || map[k][0])));
    s.onchange = () => { sel[k] = map[k] ? map[k][+s.value] : +s.value; render(); };
  });
}

// ---------- plan / elevation drawing ----------
// circles with grid names; when they are too close, only every second, fifth … is written
function bubbles(g, list) {
  if (!list.length) return;
  const gap = list.length > 1 ? Math.min(...list.slice(1).map((q, i) => Math.hypot(q[0] - list[i][0], q[1] - list[i][1]))) : 99, every = gap >= 21 ? 1 : gap >= 11 ? 2 : 5;
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.setLineDash([]);
  list.forEach(([x, y, t], i) => {
    if (i % every && i !== list.length - 1 || (i !== list.length - 1 && every > 1 && list.length - 1 - i < every)) return;
    g.beginPath(); g.arc(x, y, 9.5, 0, 2 * Math.PI); g.fillStyle = '#06222e'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#e3f4f9'; g.stroke();
    g.fillStyle = '#ffffff'; g.font = '600 11px Inter, sans-serif'; g.fillText(t, x, y + 0.5);
  });
  g.restore();
}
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
  const block = w => { const h = WCFG.wall(view).h; if (!h) return; g.fillStyle = 'rgba(120,110,100,.55)'; g.fillRect(ox, oy - h * sc, w * sc, h * sc); };
  if (roof) {
    for (const y of Ly.ys) line([0, y, 0], [P.B, y, 0]);
    g.setLineDash([4, 4]);
    for (const s of Ly.ss) { const x = s * Math.cos(a); line([x, 0, 0], [x, P.L, 0]); line([P.B - x, 0, 0], [P.B - x, P.L, 0]); }
    g.setLineDash([]); g.lineWidth = 2; line([P.B / 2, 0, 0], [P.B / 2, P.L, 0]);
    for (const q of windPurlins(Ly)) line([q.x, q.y0, 0], [q.x, q.y1, 0]);
  } else if (view === 'x0' || view === 'xB') {
    for (const y of Ly.ys) line([0, y, 0], [0, y, P.he]);
    g.setLineDash([4, 4]); for (const z of Ly.zs[view]) line([0, 0, z], [0, P.L, z]); g.setLineDash([]); block(P.L);
  } else {
    for (const x of Ly.xw(view)) line([x, 0, 0], [x, 0, T.roofZ(x)]);
    g.setLineDash([4, 4]); for (const z of Ly.zg[view]) line([0, 0, z], [P.B, 0, z]); g.setLineDash([]); block(P.B);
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
  // grid lines: numbers along the length, letters across the width
  const gs = roof || view === 'x0' || view === 'xB' ? Ly.ys.map((y, i) => [ox + y * sc, i + 1]) : gridX(Ly).filter(x => Ly.xw(view).some(v => Math.abs(v - x) < 0.02)).map(x => [ox + x * sc, colName(Ly, x)]);
  bubbles(g, gs.map(q => [q[0], roof ? oy + ext[1] * sc + 16 : oy + 16, q[1]]));
  if (roof) bubbles(g, gridX(Ly).map((x, i) => [ox - 16, oy + x * sc, letter(i)]));
  // axis labels and wind
  g.fillStyle = '#94b6c2'; g.font = '13px Inter, sans-serif'; g.textAlign = 'left';
  const names = { roof: 'Roof plan: length along, span across, ridge in the middle', x0: 'Side wall left', xB: 'Side wall right', y0: 'End wall left (grid 1)', yL: `End wall right (grid ${Ly.ys.length})` };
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
  const W = 600, H = 260, x0 = 50, x1 = W - 50, yb = 150, L = span(m), X = t => x0 + (x1 - x0) * t;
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
  if (M.post) { // wind columns and the hinges at the rafter ends
    const X1 = layout().xw(M.post).slice(1, -1);
    for (const x of X1) s += `<line x1="${X(x)}" y1="${Y(0)}" x2="${X(x)}" y2="${Y(T.roofZ(x))}" stroke="currentColor" stroke-width="3" stroke-opacity=".6"/>`;
    for (const x of [0, ...X1, P.B]) s += `<circle cx="${X(x)}" cy="${Y(T.roofZ(x))}" r="4.5" fill="var(--card, #fff)" stroke="currentColor" stroke-width="1.5"/>`;
  }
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
  const rows = results.concat((M.more || []).map(m => integrate(m))).flatMap(r => r.parts.map(p => `<tr><td>${p.m.name}</td><td>${p.zones}</td><td>${(p.t0 * span(p.m)).toFixed(2)}–${(p.t1 * span(p.m)).toFixed(2)}</td><td>${p.vary ? fmt(p.q0) + ' to ' + fmt(p.q1) : fmt(p.q)}</td></tr>`));
  $('mt').tBodies[0].innerHTML = rows.join('');
  allCases(Ly);
  if (!M.list.length) { $('diag').innerHTML = ''; $('mStats').innerHTML = ''; return; }
  const stat = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`;
  if (ls.type === 'frame') {
    diagFrame(M, results);
    const raf = results.slice(1, -1), last = results[results.length - 1];
    const pk = r => r.parts.reduce((e, p) => Math.abs(p.q) > Math.abs(e) ? p.q : e, 0);
    const up = Math.min(...raf.flatMap(r => r.parts.map(p => p.q)));
    $('mStats').innerHTML = stat('Left column, peak', fmt(pk(results[0])) + ' kN/m') + stat('Rafters, worst uplift', fmt(up) + ' kN/m') + stat('Right column, peak', fmt(pk(last)) + ' kN/m');
    if (M.post) { const m = endRafters(Ly, M.post).map(s => [s[0].name.split(',')[0], rafterStats(s).Mmax]).reduce((e, v) => Math.abs(v[1]) > Math.abs(e[1]) ? v : e); $('mStats').innerHTML += stat('Largest rafter moment', `${fmt(m[1])} kNm (${m[0]})`); }
  } else {
    const m = M.list[0], r = results[0], st = beamStats(r.samples, span(m));
    diagBeam(m, r, st);
    $('mStats').innerHTML = stat('Total force', fmt(st.W) + ' kN') + stat('Reactions', `${fmt(st.RA)} / ${fmt(st.RB)} kN`) + stat('Max moment', `${fmt(st.Mmax)} kNm`) + stat('at', `${st.xm.toFixed(2)} m`);
    if (M.wcol) $('mStats').innerHTML = stat('Total force', fmt(st.W) + ' kN') + stat('Base reaction', fmt(st.RA) + ' kN') + stat('Top reaction, force in the wind purlin', fmt(st.RB) + ' kN') + stat('Max moment', `${fmt(st.Mmax)} kNm at ${st.xm.toFixed(2)} m`)
      + (WCFG.end(M.wcol.wall) === 'post' ? stat('Vertical force from the rafters (+ down, − uplift)', fmt(topForce(Ly, M.wcol.wall, M.wcol.k)) + ' kN') : '');
  }
}
function allCases(Ly) {
  const combos = [], flat = T.P.alpha < 5;
  for (const d of [0, 90, 180, 270]) for (const rc of ['neg', 'pos']) for (const cpi of [0.2, -0.3]) {
    if (d % 180 === 90 && !flat && rc === 'pos') continue; // Table 7.4b has one set of values
    combos.push([d, rc, cpi]);
  }
  const M0 = members(Ly), top = M0.wcol && WCFG.end(M0.wcol.wall) === 'post';
  const frame = ls.type === 'frame', rows = combos.map(([d, rc, cpi]) => T.withCase(d, rc, cpi, () => {
    const M = members(Ly); if (!M.list.length) return null;
    const res = M.list.map(m => integrate(m, 120, 60));
    const ext = r => r.samples.reduce((e, s) => Math.abs(s.q) > Math.abs(e) ? s.q : e, 0);
    const vals = frame ? res.map(ext) : (() => { const r = res[0], q = r.samples.map(s => s.q), st = beamStats(r.samples, span(M.list[0])); return [Math.max(...q), Math.min(...q), st.RA, st.RB, st.Mmax, ...(top ? [topForce(Ly, M.wcol.wall, M.wcol.k)] : [])]; })();
    const rcl = d % 180 === 90 && !flat ? '–' : rc === 'neg' ? 'suction' : 'pressure';
    return { d, rc, cpi, label: [`${d}°`, rcl, (cpi > 0 ? '+' : '−') + Math.abs(cpi)], vals };
  })).filter(Boolean);
  if (!rows.length) { $('allc').tHead.innerHTML = ''; $('allc').tBodies[0].innerHTML = ''; return; }
  const heads = frame ? M0.list.map(m => m.name + ' kN/m') : ['Max + kN/m', 'Max − kN/m', ...(M0.wcol ? ['Base reaction kN', 'Top reaction kN'] : ['R<sub>A</sub> kN', 'R<sub>B</sub> kN']), 'M<sub>max</sub> kNm', ...(top ? ['Rafters on column kN'] : [])];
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
$('xform').addEventListener('input', render); // girt, column and flange sizes change the end bay spans
addEventListener('resize', () => T.state.page === 'loads' && render());
T.hooks.push(() => { if (T.state.page === 'loads') render(); });
window.LD = { GAP, ENDC, wcolIn, wcolY, frameIn, windPurlins, bracingLines, endRafters, rafterStats, topForce, yAt, xAt, ends, span, WALLS, gridX, colName, letter, bubbles, layout, members, integrate, beamStats, ls, render, dims, parseList };
render();
}
