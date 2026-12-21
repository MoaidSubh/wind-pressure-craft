// Site map: locate the building on a satellite map, then accept its location.
// One source of truth: the building drawn on the map. Its reference corner (north-west outside corner) becomes the site
// only when the engineer presses "Accept location"; wind speed and terrain stay locked until then.
// Runs only when the app is opened from its own web address (the Claude sandbox blocks map services).
// Free map: Leaflet + Esri World Imagery, search by OpenStreetMap Nominatim, altitude from Open-Meteo (Copernicus DEM).
// Google map: used instead when a Google Maps API key is saved in Settings.
{
const $ = id => document.getElementById(id), S = window.SITE, T = window.WT;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GMK = 'wt-gmaps', BCK = 'wt-bc';
const gkey = () => { try { return localStorage.getItem(GMK) || ''; } catch (e) { return ''; } };
const inSandbox = !!window.claude;
let M = null;                         // map adapter
let bld = null;                       // building centre { lat, lng } or null
let accepted = false, placing = false, committing = false, elevSeq = 0;
let origin = null, off = { e: 0, n: 0 }, moveMode = false;  // building centre = placement point + offset (metres east, north)
const UF = { m: 1, cm: 0.01, mm: 0.001 }, unitF = () => UF[$('lmUnit').value] || 1;
const dec = () => ({ m: 6, cm: 7, mm: 8 })[$('lmUnit').value] || 6;
function shift(p, e, n) { return { lat: p.lat + n / 111320, lng: p.lng + e / (111320 * Math.cos(p.lat * Math.PI / 180)) }; }
function setOff(e, n) {
  if (!origin) return;
  off = { e, n }; bld = shift(origin, e, n);
  $('lmOffE').value = +(e / unitF()).toFixed(3); $('lmOffN').value = +(n / unitF()).toFixed(3);
  changed();
}

function country(lat, lng) { const f = S.features().find(f => d3.geoContains(f, [lng, lat])); return f ? f.properties.name : null; }
function msg(t, bad) { const e = $('lmMsg'); e.style.color = bad ? '#c4124f' : ''; e.innerHTML = t; }

// ---------- building geometry ----------
// The θ = 0° wind comes from the bearing set in "orient" and hits the left long wall; the length L runs at 90° to it.
function geom() {
  const B = parseFloat($('B').value) || 30, Lg = parseFloat($('L').value) || 60, o = S.bearing(0) * Math.PI / 180;
  const lat0 = bld.lat, lng0 = bld.lng, k = Math.cos(lat0 * Math.PI / 180);
  const n = [Math.sin(o), Math.cos(o)], a = [Math.sin(o + Math.PI / 2), Math.cos(o + Math.PI / 2)];
  const at = (u, v) => [lat0 + (n[1] * u + a[1] * v) / 111320, lng0 + (n[0] * u + a[0] * v) / (111320 * k)];
  const poly = [at(B / 2, -Lg / 2), at(B / 2, Lg / 2), at(-B / 2, Lg / 2), at(-B / 2, -Lg / 2)];
  // Reference corner: the north-west outside corner (looking east, the nearest corner on the left).
  const ref = poly.reduce((best, p) => (p[0] - p[1] * k) > (best[0] - best[1] * k) ? p : best);
  const off = Math.max(B, Lg) * 0.25 + 8;
  const labels = [
    { at: at(B / 2 + off, 0), t: 'θ 0°', c: '#ff2e7e' }, { at: at(0, Lg / 2 + off), t: 'θ 90°', c: '#ffd400' },
    { at: at(-B / 2 - off, 0), t: 'θ 180°', c: '#00e5ff' }, { at: at(0, -Lg / 2 - off), t: 'θ 270°', c: '#7dff4d' }];
  return { poly, ref, labels };
}
function draw(fit) {
  if (!M) return;
  if (!bld) { M.bldg(null); return; }
  const g = geom();
  M.bldg(g.poly, [g.poly[0], g.poly[1]], g.labels, g.ref, [bld.lat, bld.lng], moveMode, (lat, lng) => { const k = Math.cos(origin.lat * Math.PI / 180); setOff((lng - origin.lng) * 111320 * k, (lat - origin.lat) * 111320); });
  if (fit) M.fly(bld.lat, bld.lng, (parseFloat($('L').value) || 60) > 120 ? 16 : 17);
  const c = country(g.ref[0], g.ref[1]);
  $('lmPt').innerHTML = `Reference corner: <b>${g.ref[0].toFixed(dec())}, ${g.ref[1].toFixed(dec())}</b> · ${esc(c || 'sea or unknown country')}${accepted ? ' · <b style="color:#0d7a3a">accepted</b>' : ''}`;
  $('lmG').href = `https://www.google.com/maps/search/?api=1&query=${g.ref[0].toFixed(6)},${g.ref[1].toFixed(6)}`;
  $('lmPick').hidden = false;
}

// ---------- the three steps ----------
function ui() {
  $('lmLocate').classList.toggle('on', placing);
  $('lmClear').disabled = !bld;
  $('lmAccept').disabled = !bld || accepted;
  $('lmMove').disabled = !bld; $('lmMove').classList.toggle('on', moveMode); $('lmMove').textContent = moveMode ? '✥ Moving: drag the purple dot' : '✥ Move building';
  document.querySelectorAll('[data-mv], #lmOffE, #lmOffN').forEach(e => e.disabled = !bld);
  document.querySelectorAll('.needsite').forEach(e => e.classList.toggle('locked', !accepted));
}
function place(lat, lng, zoom) {
  origin = { lat, lng }; off = { e: 0, n: 0 }; $('lmOffE').value = 0; $('lmOffN').value = 0;
  bld = { lat, lng }; accepted = false; placing = true;
  draw(true); ui();
  msg('Building placed. Tap the map to move it, turn it with the orientation buttons, then press <b>Accept location</b>.');
}
function locate() {
  placing = true; ui();
  msg(bld ? 'Tap the map to move the building, or search a place.' : 'Tap the map where the building stands, or search a place, or use My location.');
}
function clearLoc() {
  bld = null; origin = null; accepted = false; placing = false; elevSeq++; moveMode = false;
  try { localStorage.removeItem(BCK); } catch (e) {}
  draw(false); $('lmPick').hidden = true; S.clearSite(); ui();
  msg('Building location cleared. Press <b>Locate the building</b> to start again.');
}
function commit() {
  const g = geom(); committing = true;
  try { S.setSite(g.ref[0], g.ref[1]); } finally { committing = false; }
  try { localStorage.setItem(BCK, JSON.stringify(bld)); } catch (e) {}
  return g;
}
async function accept() {
  if (!bld) return;
  accepted = true; placing = false; moveMode = false;
  const g = commit(); draw(false); ui();
  msg(`<b style="color:#0d7a3a">Location accepted: ${g.ref[0].toFixed(dec())}, ${g.ref[1].toFixed(dec())}${S.site.country ? ', ' + esc(S.site.country) : ''}.</b> Reading the altitude… Wind speed and terrain are now open below.`);
  const my = ++elevSeq;
  try {
    const a = await M.elev(g.ref[0], g.ref[1]); if (my !== elevSeq) return;
    $('alt').value = Math.max(0, Math.round(a)); $('alt').dispatchEvent(new Event('input', { bubbles: true }));
    msg(`<b style="color:#0d7a3a">Location accepted: ${g.ref[0].toFixed(dec())}, ${g.ref[1].toFixed(dec())}${S.site.country ? ', ' + esc(S.site.country) : ''}, altitude ${Math.round(a)} m.</b> Wind speed and terrain are now open below.`);
  } catch (e) { if (my === elevSeq) msg('<b style="color:#0d7a3a">Location accepted.</b> The altitude could not be read: type it in Site location.'); }
}
// Orientation or size changes move the reference corner: keep an accepted site in step.
function changed() { if (!bld) return; if (accepted) commit(); draw(false); }

async function doSearch() {
  const q = $('lmQ').value.trim(), out = $('lmRes'); out.innerHTML = '';
  if (!q) return;
  const p = S.parseLoc(q);
  if (p) { place(p[0], p[1]); return; }
  if (/goo\.gl|maps\.app/.test(q)) { msg('A short Google Maps link holds no coordinates. Search the place name instead, or tap the map.', true); return; }
  msg('Searching…');
  try {
    const r = await M.search(q);
    if (!r.length) { msg('Nothing found. Try another spelling, a nearby town, or tap the map.', true); return; }
    if (r.length === 1) { place(r[0].lat, r[0].lng); return; }
    msg('Pick a result.');
    out.innerHTML = r.map((x, i) => `<button type="button" class="lmr" data-i="${i}">${esc(x.name)}</button>`).join('');
    out.querySelectorAll('.lmr').forEach(b => b.onclick = () => { const x = r[+b.dataset.i]; out.innerHTML = ''; place(x.lat, x.lng); });
  } catch (e) { msg('Search failed: ' + esc(e.message), true); }
}
function onTap(lat, lng) { if (placing) place(lat, lng); else msg(accepted ? 'The location is accepted. Press <b>Locate the building</b> to move it, or <b>Clear building location</b> to start again.' : 'Press <b>Locate the building</b> first.'); }

// ---------- free map (Leaflet) ----------
function leafletMap() {
  const map = L.map('lmap', { zoomControl: true, worldCopyJump: true }).setView([34.8, 38.5], 6);
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' });
  const lbl = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 });
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' });
  const hyb = L.layerGroup([sat, lbl]).addTo(map);
  L.control.layers({ 'Satellite': hyb, 'Streets': osm }, null, { position: 'topright' }).addTo(map);
  const lowz = () => $('lmap').classList.toggle('lowz', map.getZoom() < 15); map.on('zoomend', lowz); lowz();
  const dot = c => L.divIcon({ className: '', html: `<div style="width:16px;height:16px;border-radius:50%;background:${c};border:3px solid #fff;box-shadow:0 1px 4px #0008"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
  const grp = L.layerGroup().addTo(map);
  map.on('click', e => onTap(e.latlng.lat, e.latlng.lng));
  return {
    name: 'Free satellite map',
    fly(lat, lng, z) { map.setView([lat, lng], z || Math.max(map.getZoom(), 15)); },
    resize() { map.invalidateSize(); },
    bldg(poly, wind, labels, ref, centre, movable, onDrag) {
      grp.clearLayers(); if (!poly) return;
      L.polygon(poly, { color: '#ffffff', weight: 2, fillColor: '#7048e8', fillOpacity: 0.45, interactive: false }).addTo(grp);
      L.polyline(wind, { color: '#ff2e7e', weight: 6, interactive: false }).addTo(grp);
      labels.forEach(l => L.marker(l.at, { interactive: false, icon: L.divIcon({ className: '', html: `<div class="blab" style="border-color:${l.c}">${l.t}</div>`, iconSize: [0, 0] }) }).addTo(grp));
      L.marker(ref, { interactive: false, icon: dot('#ff2e7e') }).addTo(grp);
      const cm = L.marker(centre, { interactive: !!movable, draggable: !!movable, icon: L.divIcon({ className: 'bcent' + (movable ? ' mv' : ''), html: '<div></div>', iconSize: [28, 28], iconAnchor: [14, 14] }) }).addTo(grp);
      if (movable) { cm.on('dragend', e => { const p = e.target.getLatLng(); onDrag(p.lat, p.lng); }); }
    },
    async search(q) {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=en&q=' + encodeURIComponent(q));
      if (!r.ok) throw new Error('search service answered ' + r.status);
      return (await r.json()).map(x => ({ name: x.display_name, lat: +x.lat, lng: +x.lon }));
    },
    async elev(lat, lng) {
      const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(6)}&longitude=${lng.toFixed(6)}`);
      const j = await r.json(); if (!r.ok || !j.elevation) throw new Error('no elevation'); return j.elevation[0];
    }
  };
}

// ---------- Google map (user's key) ----------
function loadGoogle(key) {
  return new Promise((res, rej) => {
    window.__wtGm = () => res();
    window.gm_authFailure = () => rej(new Error('Google refused the key'));
    const s = document.createElement('script');
    s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&v=weekly&callback=__wtGm';
    s.async = true; s.onerror = () => rej(new Error('Google Maps could not load')); document.head.appendChild(s);
    setTimeout(() => rej(new Error('Google Maps took too long to load')), 15000);
  });
}
function googleMap() {
  const g = google.maps, el = $('lmap');
  const map = new g.Map(el, { center: { lat: 34.8, lng: 38.5 }, zoom: 6, mapTypeId: 'hybrid', gestureHandling: 'greedy', streetViewControl: false, fullscreenControl: false });
  const geo = new g.Geocoder(), ele = new g.ElevationService();
  let objs = [];
  map.addListener('click', e => onTap(e.latLng.lat(), e.latLng.lng()));
  return {
    name: 'Google Maps',
    fly(lat, lng, z) { map.setCenter({ lat, lng }); map.setZoom(z || Math.max(map.getZoom(), 15)); },
    resize() {},
    bldg(poly, wind, labels, ref, centre, movable, onDrag) {
      objs.forEach(o => o.setMap(null)); objs = []; if (!poly) return;
      if (movable) { const cm = new g.Marker({ map, position: { lat: centre[0], lng: centre[1] }, draggable: true, icon: { path: g.SymbolPath.CIRCLE, scale: 12, fillColor: '#7048e8', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 } }); cm.addListener('dragend', e => onDrag(e.latLng.lat(), e.latLng.lng())); objs.push(cm); }
      const P = a => a.map(([lat, lng]) => ({ lat, lng }));
      objs.push(new g.Polygon({ map, paths: P(poly), strokeColor: '#fff', strokeWeight: 2, fillColor: '#7048e8', fillOpacity: 0.45, clickable: false }));
      objs.push(new g.Polyline({ map, path: P(wind), strokeColor: '#ff2e7e', strokeWeight: 6, clickable: false }));
      labels.forEach(l => objs.push(new g.Marker({ map, position: { lat: l.at[0], lng: l.at[1] }, icon: { path: g.SymbolPath.CIRCLE, scale: 0 }, label: { text: l.t, color: '#fff', fontWeight: '700' }, clickable: false })));
      objs.push(new g.Marker({ map, position: { lat: ref[0], lng: ref[1] }, icon: { path: g.SymbolPath.CIRCLE, scale: 8, fillColor: '#ff2e7e', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 }, clickable: false }));
    },
    search(q) {
      return new Promise((res, rej) => geo.geocode({ address: q }, (r, st) => st === 'OK' ? res(r.slice(0, 6).map(x => ({ name: x.formatted_address, lat: x.geometry.location.lat(), lng: x.geometry.location.lng() }))) : st === 'ZERO_RESULTS' ? res([]) : rej(new Error('Google search: ' + st + (st === 'REQUEST_DENIED' ? ' (turn on the Geocoding API for this key)' : '')))));
    },
    elev(lat, lng) {
      return new Promise((res, rej) => ele.getElevationForLocations({ locations: [{ lat, lng }] }, (r, st) => st === 'OK' && r[0] ? res(r[0].elevation) : rej(new Error(st))));
    }
  };
}

// ---------- move (translation) ----------
$('lmMove').onclick = () => { if (!bld) return; moveMode = !moveMode; draw(false); ui(); if (moveMode) msg('Drag the purple dot to move the building. The rotation stays as it is.'); };
document.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => {
  const st = (parseFloat($('lmStep').value) || 0) * unitF(), d = b.dataset.mv;
  setOff(off.e + (d === 'E' ? st : d === 'W' ? -st : 0), off.n + (d === 'N' ? st : d === 'S' ? -st : 0));
});
for (const id of ['lmOffE', 'lmOffN']) $(id).addEventListener('change', () => setOff((parseFloat($('lmOffE').value) || 0) * unitF(), (parseFloat($('lmOffN').value) || 0) * unitF()));
$('lmUnit').addEventListener('change', () => { document.querySelectorAll('.lmU').forEach(e => e.textContent = $('lmUnit').value); $('lmOffE').value = +(off.e / unitF()).toFixed(3); $('lmOffN').value = +(off.n / unitF()).toFixed(3); if (bld) draw(false); });

// ---------- orientation ----------
function oriUI() { const v = S.bearing(0); $('lmOri').value = Math.round(v); if (document.activeElement !== $('lmOriN')) $('lmOriN').value = +v.toFixed(1); $('lmOriV').textContent = S.comp(v); }
function setOri(v) { $('orient').value = +(((v % 360) + 360) % 360).toFixed(1); $('orient').dispatchEvent(new Event('input', { bubbles: true })); }
$('lmOri').addEventListener('input', () => setOri(+$('lmOri').value));
$('lmOriN').addEventListener('change', () => setOri(parseFloat($('lmOriN').value) || 0));
document.querySelectorAll('[data-rot]').forEach(b => b.onclick = () => setOri(S.bearing(0) + +b.dataset.rot));
$('orient').addEventListener('input', () => { oriUI(); changed(); });
for (const id of ['B', 'L']) $(id).addEventListener('input', changed);

async function start() {
  if (inSandbox) return; // keep the offline world map inside Claude
  $('lmWrap').hidden = false; $('svgWrap').hidden = true;
  const key = gkey();
  if (key) {
    try { await loadGoogle(key); M = googleMap(); }
    catch (e) { M = null; $('lmap').innerHTML = ''; msg(esc(e.message) + '. Using the free satellite map instead. Check the key in Settings.', true); }
  }
  if (!M) M = leafletMap();
  $('lmWho').textContent = M.name;
  // Typed coordinates, the AI finder and "Use location" place the building; they never set the site directly.
  S.placeAt = (lat, lng) => { place(lat, lng); $('lmap').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  // A site restored from this device (or set by an older version) is an accepted building location.
  const adopt = () => {
    if (S.site.lat == null || bld) return;
    let bc = null; try { bc = JSON.parse(localStorage.getItem(BCK) || 'null'); } catch (e) {}
    bld = bc && Math.abs(bc.lat - S.site.lat) < 0.01 && Math.abs(bc.lng - S.site.lng) < 0.01 ? bc : { lat: S.site.lat, lng: S.site.lng };
    origin = { ...bld }; off = { e: 0, n: 0 };
    accepted = true; draw(true); ui(); msg('Accepted location restored. Press <b>Clear building location</b> to start fresh.');
  };
  T.onSite = () => { if (!committing) adopt(); };
  oriUI(); ui(); adopt();
  if (!bld) msg('Press <b>Locate the building</b>, then tap the map where it stands.');
  T.hooks.push(() => { if (T.state.page === 'site' && M) M.resize(); });
}
$('lmLocate').onclick = locate;
$('lmClear').onclick = clearLoc;
$('lmAccept').onclick = accept;
$('lmGo').onclick = () => { placing = true; doSearch(); };
$('lmQ').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('lmGo').click(); } });
$('lmMe').onclick = () => {
  if (!navigator.geolocation) { msg('This device cannot give its location.', true); return; }
  msg('Reading your location…');
  navigator.geolocation.getCurrentPosition(p => place(p.coords.latitude, p.coords.longitude),
    e => msg('Location not available: ' + esc(e.message) + '. Allow location for this site in Settings > Safari.', true), { enableHighAccuracy: true, timeout: 15000 });
};
// Settings: Google Maps key
{
  const upd = () => { const k = gkey(); $('gmKey').value = ''; $('gmKey').placeholder = k ? 'Key saved (…' + k.slice(-4) + ')' : 'AIza…'; $('gmMsg').textContent = k ? 'The Site page uses Google Maps with your key.' : 'No key saved: the Site page uses the free satellite map.'; };
  $('gmSave').onclick = () => { const k = $('gmKey').value.trim(); if (!k) return; try { localStorage.setItem(GMK, k); } catch (e) {} upd(); $('gmMsg').textContent += ' Reload the page to switch maps.'; };
  $('gmDel').onclick = () => { try { localStorage.removeItem(GMK); } catch (e) {} upd(); $('gmMsg').textContent += ' Reload the page to switch maps.'; };
  upd();
}
setTimeout(start, 0);
}
