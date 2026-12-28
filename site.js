// Site page: pick the location, detect the country, and derive vb,0 from National Annex data.
{
const $ = id => document.getElementById(id), T = WT;
// National Annex basic wind velocities (10-minute mean, 10 m, terrain II). Check against the current National Annex before design.
const NA = {
  'Germany': { ref: 'DIN EN 1991-1-4/NA', zones: [['Wind zone 1 (WZ1)', 22.5], ['Wind zone 2 (WZ2)', 25.0], ['Wind zone 3 (WZ3)', 27.5], ['Wind zone 4 (WZ4)', 30.0]], note: 'Sites above 800 m altitude need the altitude increase in the NA.' },
  'France': { ref: 'NF EN 1991-1-4/NA', zones: [['Zone 1', 22], ['Zone 2', 24], ['Zone 3', 26], ['Zone 4', 28]] },
  'Netherlands': { ref: 'NEN EN 1991-1-4/NB', zones: [['Area I', 29.5], ['Area II', 27.0], ['Area III', 24.5]] },
  'Spain': { ref: 'CTE DB SE-AE / UNE EN 1991-1-4 AN', zones: [['Zone A', 26], ['Zone B', 27], ['Zone C', 29]] },
  'Portugal': { ref: 'NP EN 1991-1-4 AN', zones: [['Zone A', 27], ['Zone B', 30]] },
  'Italy': { ref: 'NTC 2018 / UNI EN 1991-1-4 AN', alt: 'it', zones: [
    ['Zone 1 (Alpine north and central)', 25, 1000, 0.010], ['Zone 2 (Emilia-Romagna)', 25, 750, 0.015], ['Zone 3 (central and south mainland)', 27, 500, 0.020],
    ['Zone 4 (Sicily, Calabria)', 28, 500, 0.020], ['Zone 5 (Sardinia east)', 28, 750, 0.015], ['Zone 6 (Sardinia west)', 28, 500, 0.020],
    ['Zone 7 (Liguria)', 28, 1000, 0.015], ['Zone 8 (Trieste)', 30, 1500, 0.010], ['Zone 9 (islands and open sea)', 31, 500, 0.020]] },
  'United Kingdom': { ref: 'BS EN 1991-1-4 UK NA', alt: 'uk', map: [21.5, 31.5, 24], note: 'Read v_b,map from the NA wind map (Figure NA.1).' },
  'Ireland': { ref: 'I.S. EN 1991-1-4 NA', alt: 'uk', map: [24, 28, 26], note: 'Read v_b,map from the Irish NA wind map.' },
  'Belgium': { ref: 'NBN EN 1991-1-4 ANB', map: [23, 26, 26], note: 'Use the municipality value from the ANB table (23 to 26 m/s).' }
};
// Suggested starting values for countries without a Eurocode National Annex in the app.
// These are NOT code values checked by the app: verify against the local code before design.
const SUG = {
  'Syria': { v: 26, type: 'mean', ref: 'Syrian Arab Code, loads appendix', basis: 'No verified Syrian code value is built in. 26 m/s (10-minute mean, about 37 m/s as a 3-second gust) is an estimate from neighbouring codes: Turkey TS EN 1991-1-4 NA about 28 m/s, Egyptian ECP 201 and Gulf gust speeds about 33 to 45 m/s. Use a higher value on the coast and in exposed desert or mountain sites if your code says so.' },
  'Lebanon': { v: 26, type: 'mean', ref: 'Lebanese practice (no national wind code built in)', basis: 'Estimate from neighbouring codes, as for Syria.' },
  'Jordan': { v: 26, type: 'mean', ref: 'Jordanian National Building Code, loads', basis: 'Estimate from neighbouring codes. The Jordanian code gives its own map: check it.' },
  'Iraq': { v: 28, type: 'mean', ref: 'Iraqi building code, loads', basis: 'Estimate allowing for the strong shamal winds (about 40 m/s as a 3-second gust). Check the Iraqi code map.' },
  'Palestine': { v: 26, type: 'mean', ref: 'local practice', basis: 'Estimate from neighbouring codes.' },
  'Israel': { v: 26, type: 'mean', ref: 'SI 414', basis: 'Estimate. SI 414 gives regional values: check it.' },
  'Turkey': { v: 28, type: 'mean', ref: 'TS EN 1991-1-4 Turkish NA', basis: '28 m/s is the commonly used value; the NA map can give other values by region.' },
  'Egypt': { v: 33, type: 'gust', ref: 'ECP 201-2012', basis: 'The ECP 201 map ranges from about 30 to 42 m/s (33 m/s around Cairo, higher on the Red Sea and Mediterranean coasts). Check the map and whether your edition gives a 3-second gust.' },
  'Saudi Arabia': { v: 40, type: 'gust', ref: 'SBC 301', basis: 'SBC 301 gives 3-second gust speeds by region, roughly 38 to 45 m/s. Read the map for the site.' },
  'United Arab Emirates': { v: 45, type: 'gust', ref: 'Dubai Building Code / Abu Dhabi IBC practice', basis: '45 m/s 3-second gust is common practice. Check the authority\'s current requirement.' },
  'Kuwait': { v: 45, type: 'gust', ref: 'local practice (ASCE 7 based)', basis: 'Estimate. Check the authority\'s requirement.' },
  'Qatar': { v: 40, type: 'gust', ref: 'QCS', basis: 'Estimate. Check QCS and the authority\'s requirement.' }
};
const site = { lat: null, lng: null, country: null };
// Units for wind speeds on the Site page: values are kept in m/s inside the app.
let unit = (() => { try { return localStorage.getItem('wt-unit') || 'ms'; } catch (e) { return 'ms'; } })();
const fu = () => unit === 'kmh' ? 3.6 : 1, uName = () => unit === 'kmh' ? 'km/h' : 'm/s';
const inV = id => (parseFloat($(id).value) || 0) / fu(); // field value in m/s
const showV = x => x ? (x * fu()).toFixed(unit === 'kmh' ? 1 : 2) + ' ' + uName() : '–';
const r1 = x => +(x * fu()).toFixed(1);
T.site = site;

// ---------- map ----------
const svg = $('map'), g = svg.querySelector('g'), view = { k: 1, x: 0, y: 0 };
let proj, features = [], paths = [], drawnW = 0;
async function loadMap() {
  try {
    const r = await fetch('lib/countries-50m.json'), topo = await r.json();
    features = topojson.feature(topo, topo.objects.countries).features;
    draw(); $('mapMsg').textContent = 'Tap the map to place the site. Drag to pan, pinch or use the buttons to zoom.';
  } catch (e) { $('mapMsg').textContent = 'The map could not load. Paste coordinates instead.'; }
}
function draw() {
  const w = svg.clientWidth || 800, h = svg.clientHeight || 450; drawnW = svg.clientWidth;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  proj = d3.geoMercator().fitExtent([[0, 0], [w, h]], { type: 'Sphere' }).center([22, 42]).scale(w * 0.75).translate([w / 2, h / 2]);
  const path = d3.geoPath(proj);
  g.innerHTML = features.map((f, i) => `<path data-i="${i}" d="${path(f) || ''}"/>`).join('') + '<g id="mk"></g>';
  paths = [...g.querySelectorAll('path')];
  setView(); mark();
}
function setView() { g.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`); g.style.setProperty('--sw', 0.6 / view.k); mark(); }
function mark() {
  const mk = g.querySelector('#mk'); if (!mk) return;
  paths.forEach(p => p.classList.toggle('sel', site.country && features[+p.dataset.i].properties.name === site.country));
  if (site.lat == null) { mk.innerHTML = ''; return; }
  const [x, y] = proj([site.lng, site.lat]), r = 7 / view.k;
  mk.innerHTML = `<circle cx="${x}" cy="${y}" r="${r * 1.8}" fill="#ff2e7e" fill-opacity=".25"/><circle cx="${x}" cy="${y}" r="${r}" fill="#ff2e7e" stroke="#fff" stroke-width="${2 / view.k}"/>`;
}
function zoomAt(f, cx, cy) { const k = Math.max(0.6, Math.min(400, view.k * f)); view.x = cx - (cx - view.x) * k / view.k; view.y = cy - (cy - view.y) * k / view.k; view.k = k; setView(); }
{
  const pts = new Map(); let moved = 0, pd = 0;
  const loc = e => { const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal; return [(e.clientX - r.left) * vb.width / r.width, (e.clientY - r.top) * vb.height / r.height]; };
  svg.addEventListener('pointerdown', e => { svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, loc(e)); moved = 0; });
  svg.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const o = pts.get(e.pointerId), p = loc(e); pts.set(e.pointerId, p);
    if (pts.size === 1) { view.x += p[0] - o[0]; view.y += p[1] - o[1]; moved += Math.abs(p[0] - o[0]) + Math.abs(p[1] - o[1]); setView(); }
    else if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) zoomAt(d / pd, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pd = d; moved = 99; }
  });
  svg.addEventListener('pointerup', e => {
    if (pts.size === 1 && moved < 6 && proj) { const p = loc(e), ll = proj.invert([(p[0] - view.x) / view.k, (p[1] - view.y) / view.k]); setSite(ll[1], ll[0]); }
    pts.delete(e.pointerId); pd = 0;
  });
  svg.addEventListener('pointercancel', e => { pts.delete(e.pointerId); pd = 0; });
  svg.addEventListener('wheel', e => { e.preventDefault(); const p = loc(e); zoomAt(Math.exp(-e.deltaY * 0.0015), p[0], p[1]); }, { passive: false });
  $('zin').onclick = () => zoomAt(1.6, svg.viewBox.baseVal.width / 2, svg.viewBox.baseVal.height / 2);
  $('zout').onclick = () => zoomAt(1 / 1.6, svg.viewBox.baseVal.width / 2, svg.viewBox.baseVal.height / 2);
  $('zsite').onclick = () => centerOn();
}

function centerOn(k = 5) {
  if (site.lat == null || !features.length) return;
  if (!proj || (svg.clientWidth && svg.clientWidth !== drawnW)) draw();
  const [x, y] = proj([site.lng, site.lat]), vb = svg.viewBox.baseVal;
  view.k = k; view.x = vb.width / 2 - x * view.k; view.y = vb.height / 2 - y * view.k; setView();
}
// ---------- location ----------
function parseLoc(s) {
  s = decodeURIComponent(s || '');
  const pats = [/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, /[?&](?:q|ll|query|center|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/];
  for (const p of pats) { const m = s.match(p); if (m) return [+m[1], +m[2]]; }
  const any = s.match(/(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{1,3}\.\d{3,})/); if (any) return [+any[1], +any[2]];
  const dms = s.match(/(\d+)°\s*(\d+)'\s*([\d.]+)"?\s*([NS])\s*,?\s*(\d+)°\s*(\d+)'\s*([\d.]+)"?\s*([EW])/i);
  if (dms) { const v = (d, m, x, h) => (+d + m / 60 + x / 3600) * (/[SW]/i.test(h) ? -1 : 1); return [v(dms[1], dms[2], dms[3], dms[4]), v(dms[5], dms[6], dms[7], dms[8])]; }
  return null;
}
function setSite(lat, lng) {
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return;
  site.lat = lat; site.lng = lng;
  const f = features.find(f => d3.geoContains(f, [lng, lat]));
  site.country = f ? f.properties.name : null;
  // A new country starts a fresh code entry.
  if (site.lastCountry !== undefined && site.lastCountry !== site.country) {
    for (const id of ['cname', 'gust']) { delete $(id).dataset.touched; $(id).value = ''; }
    if ($('cAiOut')) $('cAiOut').innerHTML = '';
  }
  site.lastCountry = site.country;
  $('lat').value = lat.toFixed(8); $('lng').value = lng.toFixed(8);
  $('gmap').href = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`; $('gmap').hidden = false;
  $('country').textContent = site.country || 'Sea or unknown country';
  if (site.country && NA[site.country]) $('na').value = site.country; else if (/United States/.test(site.country || '')) $('na').value = 'asce'; else $('na').value = 'other';
  if (!$('cname').dataset.touched) $('cname').value = SUG[site.country] ? SUG[site.country].ref : '';
  if (T.codeAiUI) T.codeAiUI();
  $('asLink').href = `https://ascehazardtool.org/`;
  if (SUG[site.country] && !$('gust').dataset.touched) { $('gust').value = r1(SUG[site.country].v); $('gtype').value = SUG[site.country].type; }
  naUI(); mark(); save(); tSug = null; $('tSugOut').innerHTML = ''; document.querySelectorAll('#terrCard .tsug').forEach(e => e.remove());
  if (T.onSite) T.onSite(lat, lng);
}
$('locUse').onclick = () => {
  const raw = $('locIn').value.trim(), p = parseLoc(raw), msg = $('locMsg');
  msg.style.color = '';
  if (p) {
    window.SITE.placeAt(p[0], p[1]);
    msg.innerHTML = `<b style="color:#0d7a3a">Site placed at ${p[0].toFixed(5)}, ${p[1].toFixed(5)}${site.country ? ' (' + site.country + ')' : ''}.</b> The map is centred on the pink marker.`;
    svg.classList.remove('flash'); void svg.offsetWidth; svg.classList.add('flash');
  } else if (/goo\.gl|maps\.app/.test(raw)) {
    msg.style.color = '#c4124f';
    msg.innerHTML = '<b>This is a short share link, which holds no coordinates.</b> The page cannot open it (the sandbox blocks other websites). In Google Maps, press and hold the site until a pin drops, tap the coordinates shown (for example 35.5953, 36.1769) to copy them, and paste them here. <a href="' + raw.replace(/"/g, '') + '" target="_blank" rel="noopener">Open the short link in Google Maps</a>';
    const d = document.querySelector('#sform details'); if (d) d.open = true;
  } else { msg.style.color = '#c4124f'; msg.textContent = 'No coordinates found. Paste "lat, lng" (for example 35.5953, 36.1769) or a long Google Maps link containing @lat,lng.'; }
};
$('locIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('locUse').click(); } });
for (const id of ['lat', 'lng']) $(id).addEventListener('change', () => { const a = parseFloat($('lat').value), b = parseFloat($('lng').value); if (isFinite(a) && isFinite(b)) window.SITE.placeAt(a, b); });

// ---------- wind speed ----------
$('na').innerHTML = Object.keys(NA).map(k => `<option>${k}</option>`).join('') + '<option value="asce">ASCE 7 wind map (USA and others)</option><option value="other">Other code: insert the correct official or custom code name</option>';
function naUI() {
  const c = NA[$('na').value], z = $('zone');
  $('zoneRow').hidden = !(c && c.zones); $('mapRow').hidden = !(c && c.map); $('otherRow').hidden = !!c || $('na').value === 'asce'; $('asceRow').hidden = $('na').value !== 'asce';
  if (c && c.zones) { const old = z.value; z.innerHTML = c.zones.map((q, i) => `<option value="${i}">${q[0]}, vb,0 = ${showV(q[1])}</option>`).join(''); if (old && +old < c.zones.length) z.value = old; }
  if (c && c.map && !$('vmap').dataset.touched) $('vmap').value = r1(c.map[2]);
  if (c && c.map) $('vmap').setAttribute('min', r1(c.map[0])), $('vmap').setAttribute('max', r1(c.map[1]));
  calcV();
}
function calcV() {
  const c = NA[$('na').value], A = Math.max(0, parseFloat($('alt').value) || 0);
  let v = null, how = ''; $('sugBox').hidden = true;
  if ($('na').value === 'asce') {
    // ASCE 7: V is a 3-second gust at 10 m (33 ft), exposure C, with the return period of the risk category.
    const V = (parseFloat($('asV').value) || 0) * ($('asU').value === 'mph' ? 0.44704 : $('asU').value === 'kmh' ? 1 / 3.6 : 1);
    const T_ = +$('asR').value, cp = Math.sqrt((1 - 0.2 * Math.log(-Math.log(1 - 1 / T_))) / (1 - 0.2 * Math.log(-Math.log(0.98))));
    if (V > 0) { const vm = V / 1.43; v = vm / cp;
      how = `ASCE 7 map V = ${V.toFixed(1)} m/s (3-second gust, ${T_}-year, exposure C). 10-minute mean: ${V.toFixed(1)} ÷ 1.43 = ${vm.toFixed(2)} m/s. From ${T_} to 50 years with the EN 1991-1-4 c<sub>prob</sub> (K = 0.2, n = 0.5): c<sub>prob</sub> = ${cp.toFixed(3)}, so v<sub>b,0</sub> = ${vm.toFixed(2)} ÷ ${cp.toFixed(3)} = ${v.toFixed(2)} m/s. Exposure C is a little smoother than terrain II, so this value is slightly on the safe side.`; }
    else how = 'Read V for the site from the ASCE 7 wind map (or the ASCE Hazard Tool) and type it in.';
  } else if (!c) {
    const sg = SUG[site.country], x = +inV('gust').toFixed(3), gt = $('gtype').value;
    $('sugBox').hidden = !sg && !site.country;
    if (!sg && site.country) $('sugBox').innerHTML = `No wind code of ${site.country} is built into the app. Tap <b>Find the wind code of ${site.country} with AI</b>, or type the code name and its value.`;
    if (sg) $('sugBox').innerHTML = `No ${site.country} code value is built into the app, so the box below starts with an estimate of ${showV(sg.v)} (${sg.type === 'gust' ? '3-second gust' : '10-minute mean'}) from neighbouring codes. Replace it with the value from your code. <details><summary>Where the estimate comes from</summary>${sg.ref}. ${sg.basis}</details>`;
    if (x > 0 && gt === 'gust') { v = x / 1.43; how = `3-second gust ${x} m/s ÷ 1.43 (gust to 10-minute mean, open terrain) = ${v.toFixed(2)} m/s.`; }
    else if (x > 0) { v = x; how = `10-minute mean basic wind velocity v<sub>b,0</sub> = ${x} m/s from the local code.`; }
    else how = 'Enter the basic wind speed from your local code and say whether it is a 10-minute mean or a 3-second gust.';
    if (sg && x === sg.v) how += ' <b>This is the app\'s suggested value: check it against the local code.</b>';
  } else if (c.zones) {
    const q = c.zones[+$('zone').value || 0]; v = q[1]; how = `${c.ref}: ${q[0]}, v<sub>b,0</sub> = ${q[1]} m/s`;
    if (c.alt === 'it' && A > q[2]) { v = q[1] + q[3] * (A - q[2]); how += ` + k<sub>a</sub>(a<sub>s</sub> − a<sub>0</sub>) = ${q[1]} + ${q[3]} × (${A} − ${q[2]}) = ${v.toFixed(2)} m/s`; }
    else if (c.alt === 'it') how += ` (altitude ${A} m is below a<sub>0</sub> = ${q[2]} m)`;
  } else {
    const vm = +inV('vmap').toFixed(3) || c.map[2];
    if (c.alt === 'uk') { const ca = 1 + 0.001 * A; v = vm * ca; how = `${c.ref}: v<sub>b,0</sub> = v<sub>b,map</sub> × c<sub>alt</sub> = ${vm} × (1 + 0.001 × ${A}) = ${v.toFixed(2)} m/s (c<sub>alt</sub> for z ≤ 10 m, conservative above)`; }
    else { v = vm; how = `${c.ref}: v<sub>b,0</sub> = ${vm} m/s`; }
  }
  if (c && c.note) how += `<br>${c.note}`;
  site.vCode = v;
  const E = T.era && T.era.ok && T.era.lat === site.lat && T.era.lng === site.lng ? T.era : null;
  if (T.eraCompare) T.eraCompare(v, E);
  const cx = +inV('cust').toFixed(3), cg = $('ctype').value === 'gust', vc = cx > 0 ? (cg ? cx / 1.43 : cx) : null;
  const f2 = showV, zc = NA[$('na').value];
  $('vEra').textContent = f2(E && E.vb); $('vEraSub').textContent = E ? `50-year, ${E.y0} to ${E.y1}` : 'press Compute';
  $('vCode').textContent = f2(v); $('vCodeSub').textContent = $('na').value === 'asce' ? 'ASCE 7, risk category ' + $('asR').selectedOptions[0].textContent.split(' ')[0] : zc ? zc.ref + (zc.zones ? ', ' + zc.zones[+$('zone').value || 0][0] : '') : (SUG[site.country] && Math.abs(inV('gust') - SUG[site.country].v) < 0.05 ? 'estimate, replace with your code value' : $('cname').value.trim() ? $('cname').value.trim() : site.country ? site.country + ' code' : '');
  $('vCust').textContent = f2(vc); $('vCustSub').textContent = vc && cg ? `${showV(cx)} gust ÷ 1.43` : '';
  const src = $('vsrc').value, codeHow = how;
  if (src === 'era') { v = E ? E.vb : null; how = E ? `ERA5 weather record (${E.y0} to ${E.y1}, ${E.n} years): 50-year value v<sub>b,0</sub> = ${E.vb.toFixed(2)} m/s.` : 'Press Compute from the weather record.'; }
  else if (src === 'custom') { v = vc; how = vc ? (cg ? `Custom 3-second gust ${cx} m/s ÷ 1.43 = ${vc.toFixed(2)} m/s.` : `Custom value v<sub>b,0</sub> = ${cx} m/s.`) : 'Type your value.'; }
  $('vHow').innerHTML = how; $('vOut').textContent = f2(v); site.vb0 = v;
  document.querySelectorAll('#wform .vopt').forEach(o => { const on = o.dataset.src === src; o.classList.toggle('sel', on); o.querySelector('input[name=vpick]').checked = on; });
  $('vSrcTxt').textContent = src === 'era' ? (E ? 'From the weather record' : 'Weather record not computed yet') : src === 'custom' ? 'Custom value' : 'From the code' + ($('na').value === 'asce' ? ': ASCE 7' : zc ? ': ' + zc.ref : $('cname').value.trim() ? ': ' + $('cname').value.trim() : site.country ? ' of ' + site.country : '');
  return v;
}
['na', 'zone', 'alt', 'vmap', 'gust', 'gtype', 'vsrc', 'cust', 'ctype', 'asV', 'asU', 'asR', 'cname', 'cd0', 'cd90', 'cd180', 'cd270'].forEach(id => $(id).addEventListener('input', () => { if (id === 'vmap' || id === 'gust' || id === 'cname') $(id).dataset.touched = 1; id === 'na' ? naUI() : calcV(); save(); }));
$('na').addEventListener('change', naUI);
function unitUI() {
  document.querySelectorAll('.uName').forEach(e => e.textContent = uName());
  document.querySelectorAll('.useg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.u === unit)));
}
document.querySelectorAll('.useg button').forEach(b => b.onclick = () => {
  if (b.dataset.u === unit) return;
  const k = b.dataset.u === 'kmh' ? 3.6 : 1 / 3.6;
  for (const id of ['gust', 'cust', 'vmap']) { const x = parseFloat($(id).value); if (x) $(id).value = +(x * k).toFixed(1); }
  unit = b.dataset.u; try { localStorage.setItem('wt-unit', unit); } catch (e) {}
  unitUI(); naUI(); save();
});
unitUI();
document.querySelectorAll('#wform input[name=vpick]').forEach(r => r.addEventListener('change', () => { $('vsrc').value = r.value; calcV(); save(); }));
$('ctype').addEventListener('change', () => { calcV(); save(); });
$('gtype').addEventListener('change', () => { calcV(); save(); });
$('apply').onclick = () => {
  const v = calcV(); if (!v) { $('applyMsg').textContent = 'No wind speed yet.'; return; }
  $('vb0').value = v.toFixed(2); $('cat').value = $('scat').value;
  for (const d of [0, 90, 180, 270]) T.state.catDir[d] = $('cd' + d).value;
  site.applied = { v, cat: $('scat').value, zone: $('vsrc').value === 'custom' ? 'Custom value' : $('vsrc').value === 'era' && T.era && T.era.ok ? 'ERA5 50-year value (weather record)' : $('na').value + (NA[$('na').value]?.zones ? ', ' + NA[$('na').value].zones[+$('zone').value][0] : '') };
  $('vb0').dispatchEvent(new Event('input', { bubbles: true }));
  $('applyMsg').textContent = `Applied: v_b,0 = ${showV(v)}${unit === 'kmh' ? ' (' + v.toFixed(2) + ' m/s)' : ''}, terrain ${[0, 90, 180, 270].map(d => `${d}°: ${T.state.catDir[d] || $('scat').value}`).join(', ')}. Pressures and member loads now use these values.`;
  save();
};
function save() { try { localStorage.setItem('wt-site', JSON.stringify({ lat: site.lat, lng: site.lng, cc: site.country, na: $('na').value, zone: $('zone').value, alt: $('alt').value, vmap: $('vmap').value, gust: $('gust').value, gtype: $('gtype').value, vsrc: $('vsrc').value, asV: $('asV').value, asU: $('asU').value, asR: $('asR').value, cname: $('cname').value, cust: $('cust').value, ctype: $('ctype').value, orient: $('orient').value, scat: $('scat').value, cd: [0, 90, 180, 270].map(d => $('cd' + d).value), ax: site.oldEnds ? 1 : 2 })); } catch (e) {} }
function endsNote() {
  const e = $('endsNote'); e.hidden = !site.oldEnds; if (!site.oldEnds) return;
  $('endsSwap').onclick = () => { const a = $('cd90').value, b = $('cd270').value; site.oldEnds = false; $('cd90').value = b; $('cd270').value = a; T.state.catDir[90] = b; T.state.catDir[270] = a; T.update(); save(); endsNote(); };
  $('endsKeep').onclick = () => { site.oldEnds = false; save(); endsNote(); };
}
function restore() {
  let s; try { s = JSON.parse(localStorage.getItem('wt-site') || 'null'); } catch (e) {}
  if (!s) { naUI(); return; }
  for (const k of ['alt', 'vmap', 'gust', 'gtype', 'vsrc', 'asV', 'asU', 'asR', 'cname', 'cust', 'ctype', 'orient', 'scat']) if (s[k] != null) $(k).value = s[k];
  if (s.cd) [0, 90, 180, 270].forEach((d, i) => { $('cd' + d).value = s.cd[i] || ''; T.state.catDir[d] = s.cd[i] || ''; });
  // Saved before the end walls were corrected on the map, with different terrain at the two ends: ask.
  site.oldEnds = s.ax !== 2 && !!s.cd && (s.cd[1] || s.scat) !== (s.cd[3] || s.scat); endsNote();
  if (s.na) $('na').value = s.na; naUI(); if (s.zone) $('zone').value = s.zone; calcV();
  if (s.gust) $('gust').dataset.touched = 1;
  if (s.cname) $('cname').dataset.touched = 1;
  orientUI();
  site.lastCountry = s.cc;
  if (s.lat != null) { setSite(s.lat, s.lng); requestAnimationFrame(() => centerOn(3)); }
  T.update();
}
// ---------- terrain suggestion ----------
const DIRS = [0, 90, 180, 270], NAMES = { 0: 'side wall left', 90: 'end wall left', 180: 'side wall right', 270: 'end wall right' };
const comp = b => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((b % 360) + 360) % 360 / 45) % 8];
// Seen from above, with the side wall left to the west, the end wall left (grid 1) is to the south: the same building as in the 3D view,
// the Member loads plan and the exported files. (Up to v1.4.5 the two end walls were exchanged on the map.)
const bearing = d => (((parseFloat($('orient').value) || 0) - d) % 360 + 360) % 360;
function orientUI() {
  $('orientTxt').innerHTML = DIRS.map(d => `θ ${d}° (${NAMES[d]}): wind from <b>${bearing(d)}° ${comp(bearing(d))}</b>`).join('<br>');
  DIRS.forEach(d => { const l = $('cd' + d).parentElement; l.firstChild.textContent = `θ = ${d}°, ${NAMES[d]}, from ${comp(bearing(d))} `; });
}
function onLand(lng, lat) { return features.some(f => d3.geoContains(f, [lng, lat])); }
function dest(lat, lng, b, km) { const R = 6371, d = km / R, br = b * Math.PI / 180, p1 = lat * Math.PI / 180, l1 = lng * Math.PI / 180;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(br)), l2 = l1 + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [p2 * 180 / Math.PI, l2 * 180 / Math.PI]; }
let tSug = null;
function terrSuggest(apply) {
  if (site.lat == null || !features.length) { $('tSugOut').textContent = 'Place the site first.'; return; }
  const kms = [1, 2, 3, 5, 7, 10, 15, 20], coast = !onLand(site.lng, site.lat);
  tSug = {};
  const lines = DIRS.map(d => {
    const b = bearing(d); let sea = null;
    for (const km of kms) { const [la, ln] = dest(site.lat, site.lng, b, km); if (!onLand(ln, la)) { sea = km; break; } }
    const cat = sea != null && sea <= 2 ? '0' : sea != null && sea <= 10 ? 'I' : 'II';
    tSug[d] = cat;
    const why = sea == null ? 'land for 20 km upwind: II by default, raise to III or IV for suburbs, forest or town' : sea <= 2 ? `open sea about ${sea} km upwind` : `sea about ${sea} km upwind, flat coastal strip`;
    const l = $('cd' + d).parentElement, tag = l.querySelector('.tsug') || l.insertBefore(document.createElement('span'), l.querySelector('select')); tag.className = 'tsug'; tag.textContent = 'suggested ' + cat;
    return `θ ${d}° from ${comp(b)}: <b>${cat}</b>, ${why}`;
  });
  if (coast) lines.unshift('<b style="color:#c4124f">The site sits on the coastline of the coarse map, so every direction reads as sea. Set the land-side directions yourself.</b>');
  $('tSugOut').innerHTML = lines.join('<br>') + '<br><button type="button" class="btn ghost" id="tSugUse" style="margin-top:6px">Use these four</button><br><span>From a coarse world coastline (about 1 to 2 km accuracy). Built-up areas and forest are not detected: check Google Maps and adjust.</span>';
  $('tSugUse').onclick = () => { setDirCats(tSug); $('tSugOut').insertAdjacentHTML('beforeend', '<br><b style="color:#0d7a3a">Set. Pressures and Member loads now use them.</b>'); };
  if (apply) $('tSugUse').click();
}
$('tSug').onclick = () => { $('tAiOut').innerHTML = ''; terrSuggest(false); };
// Per-direction terrain: goes straight to the Pressures and Member loads pages.
function setDirCats(o) {
  for (const d of DIRS) if (o[d] != null) { $('cd' + d).value = o[d]; T.state.catDir[d] = o[d]; }
  save(); T.update();
}
DIRS.forEach(d => $('cd' + d).addEventListener('change', () => setDirCats({ [d]: $('cd' + d).value })));
$('scat').addEventListener('change', () => T.update());
$('orient').addEventListener('input', () => { orientUI(); save(); if (tSug) terrSuggest(false); });
orientUI();
loadMap().then(restore);
addEventListener('resize', () => T.state.page === 'site' && features.length && draw());
T.hooks.push(() => { if (T.state.page === 'site' && features.length && svg.clientWidth !== drawnW) draw(); });
function clearSite() {
  site.lat = site.lng = null; site.country = null; site.lastCountry = undefined;
  $('lat').value = ''; $('lng').value = ''; $('country').textContent = 'not set'; $('gmap').hidden = true;
  mark(); save(); calcV();
}
window.SITE = { placeAt: (a, b) => { setSite(a, b); centerOn(); }, clearSite, setCodeValue: (v, t) => { $('gust').value = r1(v); $('gtype').value = t; $('gust').dataset.touched = 1; $('vsrc').value = 'code'; calcV(); save(); }, showV, setDirCats, features: () => features, parseLoc, setSite, NA, SUG, site, draw, centerOn, terrSuggest, view, calcV, naUI, save, bearing, comp, orientUI };
}
