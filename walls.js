// Start page: end wall conditions, sheeting, concrete or block part of each wall, purlin section and steel, sag rods and X-bracing.
// Read by the layout (loads.js), the drawings (geom.js) and the exports (export.js). Kept on this device and in the project file.
{
const $ = id => document.getElementById(id), KEY = 'wt-walls';
const FACES = { x0: 'WL', xB: 'WR', y0: 'EL', yL: 'ER' }; // side wall left / right, end wall left / right

// ---------- purlin sections: the list the app "Robot Steel Building Purlin Pipe" accepts ----------
const sizes = (p, t) => t.split(' ').map(s => p + s);
const CAT = {
  'IPE': sizes('IPE ', '80 100 120 140 160 180 200 220 240 270 300 330 360 400 450 500 550 600'),
  'HEA': sizes('HEA ', '100 120 140 160 180 200 220 240 260 280 300 320 340 360 400 450 500 550 600 650 700 800 900 1000'),
  'HEB': sizes('HEB ', '100 120 140 160 180 200 220 240 260 280 300 320 340 360 400 450 500 550 600 650 700 800 900 1000'),
  'Cold-formed Z (SADEF)': sizes('SADEF Z', '180x1.25 180x1.5 180x1.75 180x2 180x2.5 200x1.5 200x1.75 200x2 200x2.5 200x3 200x4 250x1.5 250x1.75 250x2 250x2.5 250x3 250x3.5 250x4 300x2 300x2.5 300x3 300x3.5 300x4 300x5 350x2 350x2.5 350x3 350x3.5 350x4 375x2 375x2.5 375x3 375x4 375x5'),
  'Cold-formed C (SADEF)': sizes('SADEF C', '80x1 80x1.25 80x1.5 80x2 80x2.5 100x1 100x1.25 100x1.5 100x1.75 100x2 100x2.5 150x1.25 150x1.5 150x1.75 150x2 150x2.5 170x1.25 170x1.5 170x1.75 170x2 170x2.5 170x3 200x1.5 200x2 200x2.5 200x3 200x3.5 200x4')
};
const cold = v => /^SADEF /.test(v);
const HEA = { 100: 96, 120: 114, 140: 133, 160: 152, 180: 171, 200: 190, 220: 210, 240: 230, 260: 250, 280: 270, 300: 290, 320: 310, 340: 330, 360: 350, 400: 390, 450: 440, 500: 490, 550: 540, 600: 590, 650: 640, 700: 690, 800: 790, 900: 890, 1000: 990 };
const depth = v => { const n = +(/(\d+)/.exec(v) || [])[1]; return /^HEA/.test(v) ? HEA[n] : n; };
const DEF = { sec: 'SADEF Z200x2', cold: 'S350GD', rolled: 'S355' };
for (const k in CAT) { const g = document.createElement('optgroup'); g.label = k; CAT[k].forEach(v => g.append(new Option(v, v, v === DEF.sec, v === DEF.sec))); $('purSec').append(g); }
function steels() {
  const c = cold($('purSec').value), list = c ? ['S220GD', 'S250GD', 'S280GD', 'S320GD', 'S350GD', 'S235', 'S275', 'S355'] : ['S235', 'S275', 'S355', 'S420', 'S450', 'S460'];
  const s = $('purSteel'), was = s.value, d = c ? DEF.cold : DEF.rolled;
  s.replaceChildren(...list.map(v => new Option(v, v, v === d, v === d)));
  if (list.includes(was)) s.value = was;
}
steels();
const depthNote = () => { const h = depth($('purSec').value), p = parseFloat($('pd').value); $('purNote').textContent = h === p ? `Purlin depth ${p} mm, as the section.` : `The section is ${h} mm deep, but the purlin depth under Member depths is ${p} mm. Please make them equal.`; };

// ---------- inputs ----------
const IDS = ['ecL', 'ecR', 'shR', 'holdR', 'linR', ...Object.values(FACES).flatMap(k => ['sh' + k, 'bl' + k, 'bh' + k, 'bc' + k, 'li' + k]), 'purSec', 'purSteel', 'sagR', 'sagW', 'brS', 'brL', 'brR'];
try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s) IDS.forEach(id => { if (s[id] == null) return; $(id).value = s[id]; if (id === 'purSec') steels(); });
} catch (e) { /* ignore */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(IDS.map(id => [id, $(id).value])))); } catch (e) { /* ignore */ } };
function lock() { for (const k of Object.values(FACES)) { const off = $('bl' + k).value === 'none'; $('bh' + k).disabled = $('bc' + k).disabled = off; } }
function changed() { lock(); depthNote(); keep(); if (window.GEO) GEO.draw(); if (window.LD) LD.render(); }
IDS.forEach(id => {
  $(id).addEventListener('input', ev => {
    if (id === 'purSec') {
      steels();
      if (ev.isTrusted && $('h-pd')) { $('h-pd').value = depth($('purSec').value); $('h-pd').dispatchEvent(new Event('input', { bubbles: true })); }
    }
    changed();
  });
});
$('pd').addEventListener('input', depthNote);
document.querySelectorAll('.wform').forEach(f => f.addEventListener('submit', e => e.preventDefault()));
lock(); depthNote();

// ---------- what the other pages read ----------
// h: height of the concrete or block part (0 when none); self: that part carries its own wind down to the ground
function wall(face) {
  const k = FACES[face], on = $('bl' + k).value !== 'none', h = on ? Math.max(0, parseFloat($('bh' + k).value) || 0) : 0;
  return { h, kind: h ? $('bl' + k).value : 'none', self: h > 0 && $('bc' + k).value === 'self', sheet: $('sh' + k).value, liner: $('li' + k).value === 'yes' };
}
// how the end wall is built: 'post' = post and beam (start value), 'rigid' = a normal frame behind the wind columns
const end = face => $(face === 'yL' ? 'ecR' : 'ecL').value === 'rigid' ? 'rigid' : 'post';
const roof = () => ({ sheet: $('shR').value, holds: $('holdR').value === 'yes', liner: $('linR').value === 'yes' });
const sag = which => Math.max(0, parseInt($(which === 'roof' ? 'sagR' : 'sagW').value) || 0);
const picked = (id, n) => $(id).value.split(',').map(Number).filter(v => v >= 1 && v <= n);
// positions (from the start of the span) of n rods at equal distances
const even = (n, L) => Array.from({ length: n }, (_, i) => L * (i + 1) / (n + 1));
// buttons to choose the braced bays
function chips(Ly, colName) {
  const draw = (box, id, names) => {
    const on = new Set(picked(id, names.length)), b = $(box), sig = names.join() + '|' + [...on].join();
    if (b.dataset.sig === sig) return; b.dataset.sig = sig;
    b.replaceChildren(...names.map((t, i) => {
      const e = document.createElement('button'); e.type = 'button'; e.className = 'chipb'; e.textContent = t; e.setAttribute('aria-pressed', on.has(i + 1));
      e.onclick = () => { on.has(i + 1) ? on.delete(i + 1) : on.add(i + 1); $(id).value = [...on].sort((a, c) => a - c).join(','); $(id).dispatchEvent(new Event('input', { bubbles: true })); b.children[i].focus(); };
      return e;
    }));
  };
  draw('brSb', 'brS', Ly.ys.slice(1).map((_, i) => `${i + 1}–${i + 2}`));
  const pan = X => X.slice(1).map((x, i) => `${colName(Ly, X[i])}–${colName(Ly, x)}`);
  draw('brLb', 'brL', pan(Ly.xs)); draw('brRb', 'brR', pan(Ly.xsB));
}
// section typed in projects up to v1.4.5, such as "IPE160"
const fromOld = t => { const v = String(t || '').replace(/^\s*([A-Za-z]+)\s*(\d+)\s*$/, (_, a, n) => a.toUpperCase() + ' ' + n); return Object.values(CAT).some(l => l.includes(v)) ? v : ''; };
window.WCFG = { wall, end, roof, sag, even, picked, chips, cold, fromOld, get purlin() { return { sec: $('purSec').value, steel: $('purSteel').value }; } };
}
