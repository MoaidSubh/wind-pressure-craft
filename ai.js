// AI site finder: asks the AI connection chosen in the app shell (menu Activate), with web search and image reading.
{
const $ = id => document.getElementById(id), S = window.SITE, T = window.WT;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SECT = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const CATS = ['0', 'I', 'II', 'III', 'IV'];
let img = null, busy = false;
// Every AI call goes through the app shell (AIShell.ask): the shell owns the keys, providers and models.
const b64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });
const has = () => !!(window.AIShell && AIShell.activeProvider());
// Which AI answered, for result boxes and exports. Never contains the key.
function aiUsed() {
  const i = window.AIShell ? AIShell.lastInfo() : {};
  const p = i.provider || (window.AIShell && AIShell.activeProvider()) || '', m = i.model || (window.AIShell && AIShell.activeModel()) || '';
  return p ? ((window.AIShell.providers[p] || {}).name || p) + (m ? ', model ' + m : '') : 'no AI';
}
async function askJSON(text, opts) {
  opts = opts || {};
  const images = [];
  for (const im of opts.images || []) images.push({ mime: im.type || 'image/jpeg', data: await b64(im) });
  const out = await AIShell.ask(text, { images, webSearch: !!opts.webSearch, maxTokens: opts.maxTokens || 8192 });
  const v = parseJSON(out);
  if (!v) { lastRaw = out; throw Object.assign(new Error('the AI reply could not be read as data'), { code: 'parse' }); }
  const info = AIShell.lastInfo();
  v.sources = [...(Array.isArray(v.sources) ? v.sources : []), ...(info.sources || [])];
  v.ai = aiUsed();
  return v;
}
// For other modules (terrain from the satellite image, code value search).
window.AIX = {
  has, used: aiUsed,
  hasGemini: has, // old name, kept for older module code
  ask: (text) => askJSON(text, { webSearch: true }),
  vision: (text, blob) => askJSON(text, { images: [blob] })
};
$('aiImg').onchange = e => { img = e.target.files[0] || null; $('aiImgName').textContent = img ? img.name || 'screenshot added' : ''; };
const SCHEMA = `Reply with JSON only, no prose, exactly this shape:
{"found":true|false,"place":"name you identified","lat":number,"lng":number,"coord_source":"how you got the coordinates","altitude_m":number|null,"altitude_source":"",
"country":"","sectors":{"N":{"land":"what is within about 3 km upwind in that direction","cat":"0|I|II|III|IV"},"NE":{...},"E":{...},"SE":{...},"S":{...},"SW":{...},"W":{...},"NW":{...}},
"wind":{"code":"name and edition of the local wind code","value":number|null,"type":"mean|gust","basis":"10-minute mean or 3-second gust, height, return period","zone":"zone or city entry used","note":"how sure you are and what to check"},
"sources":[{"title":"","url":"https://..."}],"warnings":""}`;
function prompt(q, imgText) {
  return `You help a structural engineer find a building site for a Eurocode EN 1991-1-4 wind load check.
Site description from the engineer: "${q || '(none)'}"${imgText ? `\nText and features read from their Google Maps screenshot: ${imgText}` : ''}
Search the web as needed, then end your answer with the JSON object only (no text after it).
Tasks:
1. Identify the site and give its latitude and longitude in decimal degrees (WGS84), as precisely as you can. If only a town is known, give its centre and say so.
2. Give the ground altitude above sea level in metres, from a reliable source.
3. For each of 8 compass directions, describe the ground within about 3 km of the site in that direction (sea, open desert, farmland, suburbs, town centre, forest, hills) and give the EN 1991-1-4 terrain category: 0 sea or coast exposed to open sea, I lakes or flat land without obstacles, II low vegetation with isolated obstacles, III suburbs, villages, forest, IV town with 15% of area covered by buildings taller than 15 m.
4. Find the basic wind speed in the code that applies in that country (for Syria the Syrian Arab Code loads annex; elsewhere the national code or National Annex). Give the value for this site, say whether it is a 10-minute mean or a 3-second gust, and the zone or table entry used. If you cannot find the code value, set value to null and explain in note. Do not invent a code value.
5. List the web pages you used.
${SCHEMA}`;
}
function sectorFor(b) { return SECT[Math.round(((b % 360) + 360) % 360 / 45) % 8]; }
async function run() {
  if (busy) return;
  if (!has()) { AIShell.message('No AI connection', 'The AI site finder needs an AI connection.\n\nOpen the menu Activate at the top and set up one connection. You can also place the building on the map by hand.', 'warn'); return; }
  const q = $('aiQ').value.trim();
  if (!q && !img) { AIShell.message('Find the site with AI', 'Type a place, or add a screenshot, first.', 'warn'); return; }
  busy = true; $('aiGo').disabled = true; $('aiOut').innerHTML = ''; lastRaw = '';
  try {
    $('aiMsg').textContent = 'The AI is searching for the site, altitude, terrain and code wind speed… (up to a minute)';
    show(await askJSON(prompt(q, img ? 'see the attached screenshot' : ''), { images: img ? [img] : [], webSearch: true }));
  } catch (e) {
    const m = e && e.message === 'No AI connection' ? '' : 'The AI could not answer: ' + (e && e.message || e) + (lastRaw ? '. Its raw answer is below; try again or add more detail.' : '');
    $('aiMsg').textContent = m;
    if (m) AIShell.message('Find the site with AI', m, 'err');
    showRaw();
  } finally { busy = false; $('aiGo').disabled = false; }
}
let lastRaw = '';
// Pull a JSON object out of a reply that may be fenced, wrapped in prose or carry citation marks.
function parseJSON(t) {
  if (!t) return null;
  t = String(t).replace(/<\/?cite[^>]*>/g, '').replace(/[“”]/g, '"');
  const cands = [];
  const f = t.match(/```(?:json)?\s*([\s\S]*?)```/i); if (f) cands.push(f[1]);
  const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) cands.push(t.slice(a, b + 1));
  for (let c of cands) {
    for (const fix of [x => x, x => x.replace(/,\s*([}\]])/g, '$1'), x => x.replace(/,\s*([}\]])/g, '$1').replace(/\/\/[^\n"]*\n/g, '\n')]) {
      try { const v = JSON.parse(fix(c)); if (v && typeof v === 'object') return v; } catch (e) {}
    }
  }
  return null;
}
function showRaw() {
  if (!lastRaw) return;
  $('aiOut').innerHTML = `<details class="aires"><summary>Show the AI's raw answer</summary><pre style="white-space:pre-wrap;font-size:12px;max-height:320px;overflow:auto"></pre></details>`;
  $('aiOut').querySelector('pre').textContent = lastRaw;
}
function show(r, imgText) {
  if (!r || !r.found || !(Math.abs(r.lat) <= 90 && Math.abs(r.lng) <= 180)) {
    $('aiMsg').textContent = 'The AI could not locate the site. Add more detail (district, nearby road or landmark) or a screenshot.';
    if (r && r.warnings) $('aiOut').innerHTML = `<div class="aires">${esc(r.warnings)}</div>`; return;
  }
  S.placeAt(+r.lat, +r.lng);
  if (r.altitude_m != null && isFinite(r.altitude_m)) { $('alt').value = Math.round(r.altitude_m); }
  const w = r.wind || {};
  if (w.value > 0) { $('na').value = S.NA[S.site.country] ? $('na').value : 'other'; if (!S.NA[S.site.country]) { $('gust').value = w.value; $('gtype').value = w.type === 'gust' ? 'gust' : 'mean'; $('gust').dataset.touched = 1; } }
  S.naUI(); S.calcV();
  const sec = r.sectors || {}, dirs = [0, 90, 180, 270];
  const terr = dirs.map(d => { const s = sectorFor(S.bearing(d)), o = sec[s] || {}; return { d, s, cat: CATS.includes(String(o.cat)) ? String(o.cat) : '', land: o.land || '' }; });
  const srcs = (r.sources || []).filter(x => /^https?:\/\//.test(x.url || '')).slice(0, 8);
  $('aiMsg').innerHTML = `<b style="color:#0d7a3a">Site placed from the AI result.</b> Check the marker, then press <b>Use these terrains</b> and <b>Apply to the building</b>.`;
  $('aiOut').innerHTML = `<div class="aires">
    <b>${esc(r.place)}</b><br>
    ${(+r.lat).toFixed(5)}, ${(+r.lng).toFixed(5)}, ${esc(r.country)}<br><span class="note">${esc(r.coord_source)}</span><br>
    Altitude: <b>${r.altitude_m != null ? Math.round(r.altitude_m) + ' m' : 'not found'}</b> <span class="note">${esc(r.altitude_source)}</span><br>
    <b>Wind:</b> ${w.value > 0 ? `<b>${esc(w.value)} m/s</b> ${w.type === 'gust' ? '3-second gust' : '10-minute mean'}` : 'no code value found'}; ${esc(w.code)} ${w.zone ? '(' + esc(w.zone) + ')' : ''}<br><span class="note">${esc(w.basis)} ${esc(w.note)}</span><br>
    <b>Terrain per direction</b> (building orientation from the terrain card):<br>
    ${terr.map(t => `θ ${t.d}° from ${t.s}: <b>${esc(t.cat || '?')}</b> <span class="note">${esc(t.land)}</span>`).join('<br>')}<br>
    <button type="button" class="btn ghost" id="aiTerr" style="margin-top:6px">Use these terrains</button>
    ${r.warnings ? `<p class="note">${esc(r.warnings)}</p>` : ''}
    ${srcs.length ? '<p class="note" style="margin:6px 0 0">Sources:<br>' + srcs.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title || x.url)}</a>`).join('<br>') + '</p>' : ''}
    <p class="note" style="margin:6px 0 0">Answered by ${esc(r.ai)}. AI answers can be wrong. Check the position on Google Maps and the wind value in the code before design.</p></div>`;
  $('aiTerr').onclick = () => { const o = {}; terr.forEach(t => { if (t.cat) o[t.d] = t.cat; }); S.setDirCats(o); $('aiTerr').textContent = 'Terrains set ✓'; };
  S.save();
}
$('aiGo').onclick = run;
}
