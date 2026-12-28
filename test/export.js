// Centreline geometry inside the cladding skin, and export of the selected member to STAAD.Pro (.std, also imported by ETABS) and Robot (.str).
{
const $ = id => document.getElementById(id), T = WT, L = LD, DEG = Math.PI / 180;
const NOUT = a => ({ x0: [-1, 0, 0], xB: [1, 0, 0], y0: [0, -1, 0], yL: [0, 1, 0], r1: [-Math.sin(a), 0, Math.cos(a)], r2: [Math.sin(a), 0, Math.cos(a)] });
const f3 = v => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4);

function opts() {
  const n = (id, d) => { const v = parseFloat($(id).value); return v >= 0 ? v : d; };
  return {
    hg: n('gd', 200) / 1000, hp: n('pd', 200) / 1000, dc: n('cd', 500) / 1000, dr: n('rd', 450) / 1000, dw: n('wd', 300) / 1000, bf: n('fl', 200) / 1000,
    base: $('base').value, sec: { col: $('secC').value.trim() || 'IPE500', raf: $('secR').value.trim() || 'IPE450', pur: WCFG.cold(WCFG.purlin.sec) ? 'IPE160' : WCFG.purlin.sec, girt: $('secG').value.trim() || 'IPE140', wcol: $('secW').value.trim() || 'IPE300' }
  };
}

// centreline model of the selected member (building axes: x across span, y along length, z up)
function centreline(Ly, M, o) {
  const P = T.P, R = T.R, a = P.alpha * DEG, ta = Math.tan(a), ca = Math.cos(a), sa = Math.sin(a);
  const xL = L.ends().x, t = o.hp + o.dr / 2;
  const yAt = L.yAt;
  const type = L.ls.type, nodes = [], mem = [], sup = [];
  const node = p => { nodes.push(p); return nodes.length; };
  const ALL = ['UX', 'UY', 'UZ', 'RX', 'RY', 'RZ'];
  if (type === 'frame') {
    const yf = yAt(M.list[0].A[1]), zE = P.he + xL * ta - t / ca, zR = R.hr - t / ca;
    const n = [[xL, yf, 0], [xL, yf, zE], [P.B / 2, yf, zR], [P.B - xL, yf, zE], [P.B - xL, yf, 0]].map(node);
    [[0, 1, 'col'], [1, 2, 'raf'], [2, 3, 'raf'], [3, 4, 'col']].forEach(([i, j, g], k) => mem.push({ n1: n[i], n2: n[j], g, skin: M.list[k] }));
    const fix = o.base === 'fixed' ? ALL : ['UX', 'UY', 'UZ', 'RX', 'RZ']; // pinned: free to rotate in the frame plane (about y)
    sup.push([n[0], fix], [n[4], fix]);
  } else if (type === 'purlin') {
    const m = M.list[0], inw = m.face === 'r1' ? [sa, 0, -ca] : [-sa, 0, -ca], h = o.hp / 2;
    const A = [m.A[0] + inw[0] * h, yAt(m.A[1]), m.A[2] + inw[2] * h], B = [m.B[0] + inw[0] * h, yAt(m.B[1]), m.B[2] + inw[2] * h];
    const n1 = node(A), n2 = node(B); mem.push({ n1, n2, g: 'pur', skin: m });
    sup.push([n1, ['UX', 'UY', 'UZ', 'RY']], [n2, ['UX', 'UZ', 'RY']]);
  } else if (type === 'girt') {
    const m = M.list[0];
    if (m.face === 'x0' || m.face === 'xB') {
      const x = m.face === 'x0' ? o.hg / 2 : P.B - o.hg / 2;
      const n1 = node([x, yAt(m.A[1]), m.A[2]]), n2 = node([x, yAt(m.B[1]), m.B[2]]); mem.push({ n1, n2, g: 'girt', skin: m });
      sup.push([n1, ['UX', 'UY', 'UZ', 'RY']], [n2, ['UX', 'UZ', 'RY']]);
    } else {
      const y = m.face === 'y0' ? o.hg / 2 : P.L - o.hg / 2, xa = m.A[0] <= 1e-6 ? xL : m.A[0], xb = m.B[0] >= P.B - 1e-6 ? P.B - xL : m.B[0];
      const n1 = node([xa, y, m.A[2]]), n2 = node([xb, y, m.B[2]]); mem.push({ n1, n2, g: 'girt', skin: m });
      sup.push([n1, ['UX', 'UY', 'UZ', 'RX']], [n2, ['UY', 'UZ', 'RX']]);
    }
  } else if (type === 'wcol') {
    const m = M.list[0], y = m.face === 'y0' ? o.hg + o.dw / 2 : P.L - o.hg - o.dw / 2, x = m.A[0];
    const n1 = node([x, y, 0]), n2 = node([x, y, T.roofZ(x) - t / ca]); mem.push({ n1, n2, g: 'wcol', skin: m });
    sup.push([n1, ['UX', 'UY', 'UZ', 'RZ']], [n2, ['UX', 'UY', 'RZ']]);
  }
  mem.forEach(m => { const p = nodes[m.n1 - 1], q = nodes[m.n2 - 1]; m.len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); });
  return { nodes, mem, sup, ALL };
}

// member loads in global axes for one wind case (kN/m along the member), mapped from the skin
function caseLoads(model, M) {
  const a = T.P.alpha * DEG, nout = NOUT(a), out = [];
  model.mem.forEach((m, k) => {
    const res = L.integrate(m.skin, 240, 120), n = nout[m.skin.face], sc = m.skin.clen ? 1 : m.skin.len / m.len; // purlins and girts already carry the load on their real span
    for (const p of res.parts) {
      const f = n.map(c => -p.q * c * sc);
      out.push({ m: k + 1, f, d1: p.t0 * m.len, d2: p.t1 * m.len, zones: p.zones });
    }
  });
  return out;
}
function allCaseLoads(model) {
  const flat = T.P.alpha < 5, cases = [];
  for (const d of [0, 90, 180, 270]) for (const rc of ['neg', 'pos']) for (const cpi of [0.2, -0.3]) {
    if (d % 180 === 90 && !flat && rc === 'pos') continue;
    const loads = T.withCase(d, rc, cpi, () => { const M = L.members(L.layout()); return caseLoads(model, M); });
    const rcl = d % 180 === 90 && !flat ? '' : rc === 'neg' ? ' ROOF SUCTION' : ' ROOF PRESSURE';
    cases.push({ title: `WIND ${d} DEG${rcl} CPI ${cpi > 0 ? '+' : ''}${cpi}`, loads });
  }
  return cases;
}

function wallLines(cmt) {
  return Object.keys(L.WALLS).map(w => [w, WCFG.wall(w)]).filter(([, c]) => c.h).map(([w, c]) => `${cmt} ${L.WALLS[w]}: ${c.kind} part up to ${c.h} m, its wind is carried by ${c.self ? 'the wall itself' : 'the steel columns'}`);
}
function header(o, M, cmt) {
  const P = T.P, R = T.R;
  return [
    `${cmt} Generated by Wind_Action_Steel_Build_I v${T.version}, ${new Date().toLocaleDateString()}`,
    `${cmt} AI connection: ${window.AIX ? AIX.used() : 'no AI'} (AI only helps find site data; all loads are calculated by the app)`,
    `${cmt} ${M.title.replace(/–/g, '-')}`,
    `${cmt} Eurocode EN 1991-1-4 recommended values (no National Annex), cpe,10, qp(ze) = ${(R.peak.q / 1000).toFixed(3)} kPa`,
    `${cmt} Building skin: span ${P.B} m, length ${P.L} m, eave ${P.he} m, pitch ${P.alpha} deg, ridge ${R.hr.toFixed(3)} m`,
    ...(() => { const s = L.layout().lists, j = a => a.map(v => +v.toFixed(3)).join(', '); return [`${cmt} Frame bays (m): ${j(s.bays)}`, `${cmt} End wall left bays (m): ${j(s.ewF)}; end wall right bays (m): ${j(s.ewB)}`, `${cmt} Purlin spacing (m): ${j(s.purl)}; girt spacing (m): ${j(s.girt)}`]; })(),
    `${cmt} Centrelines offset inside the skin: girt ${o.hg * 1000} mm, purlin ${o.hp * 1000} mm, column ${o.dc * 1000} mm, rafter ${o.dr * 1000} mm, end frame rafter flange width ${o.bf * 1000} mm, wind column ${o.dw * 1000} mm`,
    `${cmt} Grid: frames 1 to ${L.layout().ys.length} along the length, columns A to ${L.letter(L.gridX(L.layout()).length - 1)} across the width from the side wall left`,
    ...wallLines(cmt),
    ...(M.list[0].name === 'Purlin' && WCFG.cold(WCFG.purlin.sec) ? [`${cmt} Chosen purlin section: ${WCFG.purlin.sec}, ${WCFG.purlin.steel}. IPE160 is written here only as a placeholder.`] : []),
    `${cmt} Wind loads only (no dead or live load). Sections are placeholders: replace them before design.`,
    `${cmt} Loads integrated over the tributary strip on the skin and scaled to the centreline length (same total force).`
  ];
}
const secOf = (o, g) => o.sec[g];

function staad(model, cases, o, M) {
  // STAAD axes: X = across span, Y = up, Z = along building
  const S = p => [p[0], p[2], p[1]], dofMap = { UX: 'FX', UY: 'FZ', UZ: 'FY', RX: 'MX', RY: 'MZ', RZ: 'MY' };
  const L = ['STAAD SPACE', 'START JOB INFORMATION', 'ENGINEER DATE ' + new Date().toLocaleDateString(), 'END JOB INFORMATION', ...header(o, M, '*'), 'INPUT WIDTH 79', 'UNIT METER KN', 'JOINT COORDINATES'];
  model.nodes.forEach((p, i) => L.push(`${i + 1} ${S(p).map(f3).join(' ')};`));
  L.push('MEMBER INCIDENCES'); model.mem.forEach((m, i) => L.push(`${i + 1} ${m.n1} ${m.n2};`));
  L.push('DEFINE MATERIAL START', 'ISOTROPIC STEEL', 'E 2.1e+008', 'POISSON 0.3', 'DENSITY 76.8195', 'ALPHA 1.2e-005', 'DAMP 0.03', 'TYPE STEEL', 'STRENGTH FY 355000 FU 490000 RY 1.5 RT 1.2', 'END DEFINE MATERIAL');
  L.push('MEMBER PROPERTY EUROPEAN');
  const groups = {}; model.mem.forEach((m, i) => (groups[m.g] = groups[m.g] || []).push(i + 1));
  for (const g in groups) L.push(`${groups[g].join(' ')} TABLE ST ${secOf(o, g).replace(/\s+/g, '')}`);
  L.push('CONSTANTS', 'MATERIAL STEEL ALL', 'SUPPORTS');
  for (const [n, fix] of model.sup) {
    const rel = model.ALL.filter(d => !fix.includes(d)).map(d => dofMap[d]);
    L.push(`${n} ${rel.length ? 'FIXED BUT ' + rel.join(' ') : 'FIXED'}`);
  }
  cases.forEach((c, i) => {
    L.push(`LOAD ${i + 1} LOADTYPE Wind  TITLE ${c.title}`, 'MEMBER LOAD');
    for (const l of c.loads) {
      const g = { GX: l.f[0], GY: l.f[2], GZ: l.f[1] };
      for (const k in g) if (Math.abs(g[k]) > 5e-4) L.push(`${l.m} UNI ${k} ${g[k].toFixed(3)} ${l.d1.toFixed(3)} ${l.d2.toFixed(3)}`);
    }
  });
  L.push('PERFORM ANALYSIS', 'FINISH');
  return L.join('\n') + '\n';
}

function robot(model, cases, o, M) {
  // Robot axes: X across span, Y along building, Z up. Members are split where the load changes, so every load is uniform over a whole element.
  const nodes = model.nodes.map(p => p.slice()), els = [], mapLoads = cases.map(() => []);
  model.mem.forEach((m, k) => {
    const cuts = new Set([0, m.len]);
    cases.forEach(c => c.loads.filter(l => l.m === k + 1).forEach(l => { cuts.add(+l.d1.toFixed(4)); cuts.add(+l.d2.toFixed(4)); }));
    const cs = [...cuts].sort((a, b) => a - b).filter((v, i, arr) => i === 0 || v - arr[i - 1] > 1e-3);
    const p = nodes[m.n1 - 1], q = model.nodes[m.n2 - 1];
    let prev = m.n1;
    for (let i = 1; i < cs.length; i++) {
      let nid;
      if (i === cs.length - 1) nid = m.n2;
      else { const t = cs[i] / m.len; nodes.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); nid = nodes.length; }
      els.push({ n1: prev, n2: nid, g: m.g, mem: k + 1, a: cs[i - 1], b: cs[i] }); prev = nid;
    }
  });
  const Lr = ['ROBOT97', ...header(o, M, ';'), `NUMbering DIScontinuous`, `NODes ${nodes.length}  ELEments ${els.length}`, 'UNIts', 'LENgth=m  Force=kN', 'NODes'];
  nodes.forEach((p, i) => Lr.push(`${i + 1}  ${p.map(f3).join('  ')}`));
  Lr.push('ELEments'); els.forEach((e, i) => Lr.push(`${i + 1}  ${e.n1}  ${e.n2}`));
  Lr.push('PROperties', ' "S 355"');
  const groups = {}; els.forEach((e, i) => (groups[e.g] = groups[e.g] || []).push(i + 1));
  for (const g in groups) Lr.push(`${groups[g].join(' ')}  ${secOf(o, g).replace(/([A-Za-z]+)\s*(\d)/, '$1 $2')}`);
  Lr.push('SUPports');
  for (const [n, fix] of model.sup) Lr.push(`${n}  ${fix.length === 6 ? 'FIXed' : fix.join(' ')}`);
  Lr.push('LOAds');
  cases.forEach((c, i) => {
    Lr.push(`CASe # ${i + 1} ${c.title}`, 'NATure=WIND', 'ELEments');
    els.forEach((e, j) => {
      const mid = (e.a + e.b) / 2, f = [0, 0, 0];
      c.loads.filter(l => l.m === e.mem && mid >= l.d1 && mid <= l.d2).forEach(l => l.f.forEach((v, k) => f[k] += v));
      const parts = ['PX', 'PY', 'PZ'].map((k, kk) => Math.abs(f[kk]) > 5e-4 ? `${k}=${f[kk].toFixed(3)}` : '').filter(Boolean);
      if (parts.length) Lr.push(`${j + 1}  UNIform  ${parts.join(' ')}`);
    });
  });
  Lr.push('END');
  return Lr.join('\n') + '\n';
}

// ---------- purlin file for the app "Robot Steel Building Purlin Pipe" (JSON, version 0.4) ----------
function purlinFile(Ly, M) {
  const m = M.list[0], src = 'Wind_Action_Steel_Build_I', r3 = v => +v.toFixed(3) || 0, len = r3(L.span(m)), roof = WCFG.roof(), n = WCFG.sag('roof'), flat = T.P.alpha < 5, cases = [];
  for (const d of [0, 90, 180, 270]) for (const rc of ['neg', 'pos']) for (const cpi of [0.2, -0.3]) {
    if (d % 180 === 90 && !flat && rc === 'pos') continue;
    const parts = T.withCase(d, rc, cpi, () => L.integrate(L.members(Ly).list[0]).parts);
    cases.push({ name: `WIND ${d} DEG${d % 180 === 90 && !flat ? '' : rc === 'neg' ? ' ROOF SUCTION' : ' ROOF PRESSURE'} CPI ${cpi > 0 ? '+' : ''}${cpi}`, nature: 'wind', loads: parts.map(p => ({ from: r3(p.t0 * len), to: r3(p.t1 * len), value: r3(p.q) })), source: src });
  }
  return JSON.stringify({
    model: 'robot-steel-building-purlin', version: '0.4', units: { length: 'm', force: 'kN' },
    purlin: { name: M.title.split(',')[0].replace(/–/g, '-'), source: src }, span: { value: len, source: src },
    section: { value: WCFG.purlin.sec, source: 'engineer' }, steel: { value: WCFG.purlin.steel, source: 'engineer' },
    supports: { left: 'pinned', right: 'roller', source: src },
    restraints: {
      sheeting: { provided: roof.holds, source: src }, bottom_liner: { provided: roof.liner, source: src },
      sag_rods: { provided: n > 0, at: WCFG.even(n, len).map(r3), source: src }, other_points: []
    },
    cases, approved_by: '', approved_on: ''
  }, null, 2) + '\n';
}

// ---------- UI ----------
let last = null;
function build() {
  const Ly = L.layout(), M = L.members(Ly), o = opts();
  if (!M.list.length) { $('geoT').tBodies[0].innerHTML = ''; last = null; $('expText').textContent = 'Nothing to export for this selection.'; return; }
  const model = centreline(Ly, M, o);
  $('geoT').tBodies[0].innerHTML = model.mem.map((m, i) => {
    const p = model.nodes[m.n1 - 1], q = model.nodes[m.n2 - 1], f = v => v.toFixed(3);
    return `<tr><td>${i + 1} ${m.skin.name}</td><td>${f(p[0])}, ${f(p[1])}, ${f(p[2])}</td><td>${f(q[0])}, ${f(q[1])}, ${f(q[2])}</td><td>${m.len.toFixed(3)}</td></tr>`;
  }).join('');
  last = { model, o, M };
}
function fileFor(kind) {
  if (kind === 'purlin' && L.ls.type !== 'purlin') { AIShell.message('Purlin file', 'This file is for one purlin. Under Member, press Purlin, then choose the roof slope, the purlin line and the bay.', 'warn'); return null; }
  if (!last) { AIShell.message('Export', 'There is nothing to export for this selection. Choose another member.', 'warn'); return null; }
  const cases = allCaseLoads(last.model), base = (last.M.title.split(',')[0] || 'member').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase();
  if (kind === 'purlin') return { filename: base + '_purlin.json', text: purlinFile(L.layout(), last.M) };
  if (kind === 'robot') return { filename: base + '_robot.str', text: robot(last.model, cases, last.o, last.M) };
  return { filename: base + (kind === 'etabs' ? '_for_etabs.std' : '_staad.std'), text: staad(last.model, cases, last.o, last.M) };
}
let dl = null;
// Saving a file: the Claude app's downloads, the Android app's own save, the phone's share sheet, or a normal download.
const webSave = {
  async save({ filename, data }) {
    const text = await data.text();
    if (window.WTProject && await WTProject.saveExport(filename, text)) return 'project'; // into the project folder
    if (window.AndroidApp && AndroidApp.saveText) { AndroidApp.saveText(filename, text); return; }
    const file = new File([text], filename, { type: 'text/plain' });
    if ((/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: filename }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = filename; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
};
(async () => { try { dl = await window.claude?.use?.('downloads'); } catch (e) { dl = null; } if (!dl && !window.claude) dl = webSave; document.querySelectorAll('[data-exp]').forEach(b => b.hidden = !dl); $('dlNote').hidden = !!dl; })();
document.querySelectorAll('[data-exp]').forEach(b => b.onclick = async () => {
  const f = fileFor(b.dataset.exp); if (!f) return;
  $('expText').textContent = f.text; $('expName').textContent = f.filename;
  try { const w = await dl.save({ filename: f.filename, data: new Blob([f.text], { type: 'text/plain' }) }); $('expMsg').textContent = w === 'project' ? `Saved ${f.filename} in the project folder (${WTProject.folder}).` : `Saved ${f.filename}.`; }
  catch (e) { $('expMsg').textContent = 'The file was not saved. You can copy the text below instead.'; }
});
document.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { const f = fileFor(b.dataset.show); if (!f) return; $('expText').textContent = f.text; $('expName').textContent = f.filename; $('expBox').open = true; });
$('expCopy').onclick = async () => { try { await navigator.clipboard.writeText($('expText').textContent); $('expMsg').textContent = 'Copied. Paste it into a text file with the name shown.'; } catch (e) { $('expMsg').textContent = 'Copy was blocked. Select the text and copy it.'; } };
$('xform').addEventListener('input', build); $('xform').addEventListener('change', build); $('xform').addEventListener('submit', e => e.preventDefault());
T.hooks.push(() => { if (T.state.page === 'loads') build(); });
const r0 = L.render; L.render = () => { r0(); build(); };
document.querySelectorAll('[data-mt]').forEach(b => b.addEventListener('click', build));
$('lform').addEventListener('input', build);
$('msel').addEventListener('change', () => setTimeout(build, 0));
window.EX = { centreline, caseLoads, allCaseLoads, staad, robot, fileFor, build };
build();
}
