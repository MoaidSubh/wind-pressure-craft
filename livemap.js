// Live map on the Site page: satellite map with search, tap to pick and "Use this point".
// Runs only when the app is opened from its own web address (the Claude sandbox blocks map services).
// Free map: Leaflet + Esri World Imagery, search by OpenStreetMap Nominatim, altitude from Open-Meteo (Copernicus DEM).
// Google map: used instead when a Google Maps API key is saved on the Start page.
{
const $ = id => document.getElementById(id), S = window.SITE, T = window.WT;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GMK = 'wt-gmaps';
const gkey = () => { try { return localStorage.getItem(GMK) || ''; } catch (e) { return ''; } };
const inSandbox = !!window.claude;
const pick = { lat: null, lng: null, alt: null, seq: 0 };
let M = null; // map adapter: { setPick(lat,lng), setSite(lat,lng), fly(lat,lng,z), search(q) -> [{name,lat,lng}], elev(lat,lng) -> m }

function country(lat, lng) {
  const f = S.features().find(f => d3.geoContains(f, [lng, lat]));
  return f ? f.properties.name : null;
}
function msg(t, bad) { const e = $('lmMsg'); e.style.color = bad ? '#c4124f' : ''; e.innerHTML = t; }

async function setPick(lat, lng, zoom) {
  pick.lat = lat; pick.lng = lng; pick.alt = null; const my = ++pick.seq;
  M.setPick(lat, lng); if (zoom) M.fly(lat, lng, zoom);
  const c = country(lat, lng);
  $('lmPt').innerHTML = `<b>${lat.toFixed(6)}, ${lng.toFixed(6)}</b> · ${esc(c || 'sea or unknown country')} · altitude <span id="lmAlt">reading…</span>`;
  $('lmG').href = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  $('lmUse').disabled = false; $('lmPick').hidden = false;
  try {
    const a = await M.elev(lat, lng);
    if (my !== pick.seq) return;
    pick.alt = a; $('lmAlt').textContent = Math.round(a) + ' m';
  } catch (e) { if (my === pick.seq) $('lmAlt').textContent = 'not available (enter it by hand)'; }
}

function usePoint() {
  if (pick.lat == null) return;
  S.setSite(pick.lat, pick.lng);
  if (pick.alt != null) { $('alt').value = Math.max(0, Math.round(pick.alt)); $('alt').dispatchEvent(new Event('input', { bubbles: true })); }
  msg(`<b style="color:#0d7a3a">Site set: ${pick.lat.toFixed(5)}, ${pick.lng.toFixed(5)}${S.site.country ? ', ' + esc(S.site.country) : ''}${pick.alt != null ? ', altitude ' + Math.round(pick.alt) + ' m' : ''}.</b> Wind speed and terrain below are updated. Press <b>Apply to the building</b> when ready.`);
  $('sform').classList.remove('flash'); void $('sform').offsetWidth; $('sform').classList.add('flash');
}

async function doSearch() {
  const q = $('lmQ').value.trim(), out = $('lmRes'); out.innerHTML = '';
  if (!q) return;
  const p = S.parseLoc(q);
  if (p) { setPick(p[0], p[1], 17); return; }
  if (/goo\.gl|maps\.app/.test(q)) { msg('A short Google Maps link holds no coordinates. Search the place name instead, or tap the map.', true); return; }
  msg('Searching…');
  try {
    const r = await M.search(q);
    if (!r.length) { msg('Nothing found. Try another spelling, a nearby town, or tap the map.', true); return; }
    msg(r.length > 1 ? 'Pick a result, then tap the exact spot on the map.' : 'Found. Tap the exact spot on the map if needed.');
    if (r.length === 1) { setPick(r[0].lat, r[0].lng, 16); return; }
    out.innerHTML = r.map((x, i) => `<button type="button" class="lmr" data-i="${i}">${esc(x.name)}</button>`).join('');
    out.querySelectorAll('.lmr').forEach(b => b.onclick = () => { const x = r[+b.dataset.i]; out.innerHTML = ''; setPick(x.lat, x.lng, 16); });
  } catch (e) { msg('Search failed: ' + esc(e.message), true); }
}

// ---------- free map (Leaflet) ----------
function leafletMap() {
  const map = L.map('lmap', { zoomControl: true, worldCopyJump: true }).setView([34.8, 38.5], 6);
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' });
  const lbl = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 });
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' });
  const hyb = L.layerGroup([sat, lbl]).addTo(map);
  L.control.layers({ 'Satellite': hyb, 'Streets': osm }, null, { position: 'topright' }).addTo(map);
  const dot = (c) => L.divIcon({ className: '', html: `<div style="width:18px;height:18px;border-radius:50%;background:${c};border:3px solid #fff;box-shadow:0 0 0 2px ${c}55,0 1px 4px #0008"></div>`, iconSize: [18, 18], iconAnchor: [9, 9] });
  let pm = null, sm = null;
  map.on('click', e => setPick(e.latlng.lat, e.latlng.lng));
  return {
    name: 'Free satellite map',
    setPick(lat, lng) { if (!pm) pm = L.marker([lat, lng], { icon: dot('#1e88ff'), draggable: true }).addTo(map).on('dragend', e => { const p = e.target.getLatLng(); setPick(p.lat, p.lng); }); else pm.setLatLng([lat, lng]); },
    setSite(lat, lng) { if (!sm) sm = L.marker([lat, lng], { icon: dot('#ff2e7e'), interactive: false }).addTo(map); else sm.setLatLng([lat, lng]); },
    fly(lat, lng, z) { map.setView([lat, lng], z || Math.max(map.getZoom(), 15)); },
    resize() { map.invalidateSize(); },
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
  const sym = c => ({ path: g.SymbolPath.CIRCLE, scale: 9, fillColor: c, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 });
  let pm = null, sm = null;
  map.addListener('click', e => setPick(e.latLng.lat(), e.latLng.lng()));
  return {
    name: 'Google Maps',
    setPick(lat, lng) { if (!pm) { pm = new g.Marker({ map, position: { lat, lng }, icon: sym('#1e88ff'), draggable: true }); pm.addListener('dragend', e => setPick(e.latLng.lat(), e.latLng.lng())); } else pm.setPosition({ lat, lng }); },
    setSite(lat, lng) { if (!sm) sm = new g.Marker({ map, position: { lat, lng }, icon: sym('#ff2e7e'), clickable: false }); else sm.setPosition({ lat, lng }); },
    fly(lat, lng, z) { map.setCenter({ lat, lng }); map.setZoom(z || Math.max(map.getZoom(), 15)); },
    resize() {},
    search(q) {
      return new Promise((res, rej) => geo.geocode({ address: q }, (r, st) => st === 'OK' ? res(r.slice(0, 6).map(x => ({ name: x.formatted_address, lat: x.geometry.location.lat(), lng: x.geometry.location.lng() }))) : st === 'ZERO_RESULTS' ? res([]) : rej(new Error('Google search: ' + st + (st === 'REQUEST_DENIED' ? ' (turn on the Geocoding API for this key)' : '')))));
    },
    elev(lat, lng) {
      return new Promise((res, rej) => ele.getElevationForLocations({ locations: [{ lat, lng }] }, (r, st) => st === 'OK' && r[0] ? res(r[0].elevation) : rej(new Error(st))));
    }
  };
}

async function start() {
  if (inSandbox) return; // keep the offline world map inside Claude
  $('lmWrap').hidden = false; $('svgWrap').hidden = true;
  const key = gkey();
  if (key) {
    try { await loadGoogle(key); M = googleMap(); }
    catch (e) { M = null; $('lmap').innerHTML = ''; msg(esc(e.message) + '. Using the free satellite map instead. Check the key on the Start page.', true); }
  }
  if (!M) M = leafletMap();
  $('lmWho').textContent = M.name;
  let first = true;
  T.onSite = (lat, lng) => { if (!M) return; M.setSite(lat, lng); if (first) M.fly(lat, lng, 15); first = false; };
  if (S.site.lat != null) T.onSite(S.site.lat, S.site.lng);
  T.hooks.push(() => { if (T.state.page === 'site' && M) M.resize(); });
}
$('lmGo').onclick = doSearch;
$('lmQ').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
$('lmUse').onclick = usePoint;
$('lmMe').onclick = () => {
  if (!navigator.geolocation) { msg('This device cannot give its location.', true); return; }
  msg('Reading your location…');
  navigator.geolocation.getCurrentPosition(p => { msg('Your location. Check it is the site, then press Use this point.'); setPick(p.coords.latitude, p.coords.longitude, 17); },
    e => msg('Location not available: ' + esc(e.message) + '. Allow location for this site in Settings > Safari.', true), { enableHighAccuracy: true, timeout: 15000 });
};
// Start page: Google Maps key
{
  const upd = () => { const k = gkey(); $('gmKey').value = ''; $('gmKey').placeholder = k ? 'Key saved (…' + k.slice(-4) + ')' : 'AIza…'; $('gmMsg').textContent = k ? 'The Site page uses Google Maps with your key.' : 'No key saved: the Site page uses the free satellite map.'; };
  $('gmSave').onclick = () => { const k = $('gmKey').value.trim(); if (!k) return; try { localStorage.setItem(GMK, k); } catch (e) {} upd(); $('gmMsg').textContent += ' Reload the page to switch maps.'; };
  $('gmDel').onclick = () => { try { localStorage.removeItem(GMK); } catch (e) {} upd(); $('gmMsg').textContent += ' Reload the page to switch maps.'; };
  upd();
}
// The site may be restored after this script runs, so wait for the page to settle.
setTimeout(start, 0);
}
