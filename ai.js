// AI site finder: uses the built-in Claude (sample capability) with web search and image reading.
{
const $ = id => document.getElementById(id), S = window.SITE, T = window.WT;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SECT = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const CATS = ['0', 'I', 'II', 'III', 'IV'];
let sample = null, img = null, busy = false;
// ---------- Gemini (user's own key, stored on this device only) ----------
const GK = 'wt-gemini', GAPI = 'https://generativelanguage.googleapis.com/v1beta/';
const gem = (() => { try { return JSON.parse(localStorage.getItem(GK) || 'null') || {}; } catch (e) { return {}; } })();
const gsave = () => { try { localStorage.setItem(GK, JSON.stringify(gem)); } catch (e) {} };
const inSandbox = !!window.claude;
function provider() { return gem.prov === 'gemini' && gem.key ? 'gemini' : sample ? 'claude' : gem.key ? 'gemini' : null; }
function refresh() {
  const p = provider();
  $('aiCard').hidden = !p;
  $('aiWho').textContent = p === 'gemini' ? 'Gemini' : 'Claude';
  // The selector always shows the AI that is really in use; Claude can only be chosen inside the Claude app.
  const co = $('aiProv').querySelector('option[value=claude]');
  co.disabled = !sample; co.textContent = sample ? 'Claude (built in)' : 'Claude (only inside the Claude app)';
  $('aiProv').value = p || 'gemini';
  $('apiKey').placeholder = gem.key ? 'Key saved (…' + gem.key.slice(-4) + ')' : 'AIza…';
  const box = $('activeAI');
  if (box) box.innerHTML = 'Active AI: ' + (p === 'gemini' ? `<b class="on">Google Gemini</b> <span>${esc(gem.model || 'gemini-2.5-flash')}, key …${esc(gem.key.slice(-4))}${gem.ok === true ? ', tested ✓' : gem.ok === false ? ', <b style="color:#c4124f">last test failed</b>' : ', not tested yet'}</span>`
    : p === 'claude' ? '<b class="on">Claude (built in)</b> <span>no key needed inside the Claude app</span>'
    : '<b class="off">None</b> <span>Paste a Gemini key below and press Activate.</span>');
}
const SANDBOX_MSG = 'Google cannot be reached from inside Claude: this app page runs in a sandbox that blocks every outside website, so Gemini cannot work here even with a valid key. Your key is saved on this device and will work when the app is opened from its own web address. Until then the site finder uses Claude.';
async function gemFetch(path, body) {
  let r;
  try {
    r = await fetch(GAPI + path, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'x-goog-api-key': gem.key }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
  } catch (e) { const err = new Error(inSandbox ? SANDBOX_MSG : 'Could not reach Google (' + e.message + '). Check the internet connection.'); err.code = 'blocked'; throw err; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const err = new Error('Gemini answered ' + r.status + ': ' + (j.error && j.error.message || r.statusText)); err.code = r.status === 429 ? 'rate_limited' : 'gemini'; throw err; }
  return j;
}
async function gemTest() {
  const j = await gemFetch('models?pageSize=200');
  const ms = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /flash/.test(m.name) && !/lite|image|tts|live|audio|exp|preview|thinking/.test(m.name));
  const ver = n => +(n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1];
  ms.sort((a, b) => ver(b.name) - ver(a.name));
  gem.model = (ms[0] && ms[0].name.replace('models/', '')) || 'gemini-2.5-flash';
  const t = await gemFetch(`models/${gem.model}:generateContent`, { contents: [{ role: 'user', parts: [{ text: 'Reply with the single word OK.' }] }] });
  return gem.model + ' answered: ' + ((t.candidates?.[0]?.content?.parts || []).map(p => p.text).join('').trim().slice(0, 40) || '(empty)');
}
const b64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });
async function gemAsk(text, image) {
  const parts = [{ text }];
  if (image) parts.push({ inline_data: { mime_type: image.type || 'image/png', data: await b64(image) } });
  const j = await gemFetch(`models/${gem.model || 'gemini-2.5-flash'}:generateContent`, { contents: [{ role: 'user', parts }], tools: [{ google_search: {} }] });
  const c = j.candidates?.[0] || {}, out = (c.content?.parts || []).map(p => p.text || '').join('');
  const v = parseJSON(out);
  if (!v) { lastRaw = out; throw Object.assign(new Error('Gemini did not return readable data'), { code: 'parse' }); }
  const g = (c.groundingMetadata?.groundingChunks || []).map(x => x.web).filter(Boolean).map(w => ({ title: w.title, url: w.uri }));
  v.sources = [...(v.sources || []), ...g];
  return v;
}
$('gemAct').onclick = async () => {
  const k = $('apiKey').value.trim() || gem.key;
  if (!k) { $('gemMsg').textContent = 'Paste your Gemini API key first.'; return; }
  gem.key = k; gem.prov = 'gemini'; gsave(); $('apiKey').value = ''; refresh();
  $('gemMsg').style.color = ''; $('gemMsg').textContent = 'Testing Gemini…'; $('gemAct').disabled = true;
  try { const m = await gemTest(); gem.ok = true; gsave(); $('gemMsg').style.color = '#0d7a3a'; $('gemMsg').textContent = 'Gemini is active. ' + m + '. The site finder now uses Gemini.'; }
  catch (e) { gem.ok = false; if (e.code === 'blocked') gem.prov = 'claude'; gsave(); $('gemMsg').style.color = '#c4124f'; $('gemMsg').textContent = e.message; }
  finally { $('gemAct').disabled = false; refresh(); }
};
$('gemDel').onclick = () => { for (const k of Object.keys(gem)) delete gem[k]; gsave(); $('apiKey').value = ''; $('gemMsg').style.color = ''; $('gemMsg').textContent = 'Key removed from this device.'; refresh(); };
$('aiProv').onchange = () => { gem.prov = $('aiProv').value; gsave(); if (gem.prov === 'gemini' && !gem.key) $('gemMsg').textContent = 'Paste your Gemini key and press Activate.'; refresh(); };
refresh();
// For other modules: Gemini with an image and no web search (terrain from the satellite image).
window.AIX = {
  hasGemini: () => !!gem.key,
  ask: (text) => gemAsk(text), // Gemini with Google Search, JSON answer with sources
  async vision(text, blob) {
    const parts = [{ text }, { inline_data: { mime_type: blob.type || 'image/jpeg', data: await b64(blob) } }];
    const j = await gemFetch(`models/${gem.model || 'gemini-2.5-flash'}:generateContent`, { contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } });
    const out = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    const v = parseJSON(out); if (!v) throw new Error('Gemini did not return readable data');
    return v;
  }
};
(window.claude ? claude.use('sample') : Promise.resolve(null)).then(s => { sample = s; refresh(); }).catch(() => {});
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
  if (busy || !provider()) return;
  const q = $('aiQ').value.trim();
  if (!q && !img) { $('aiMsg').textContent = 'Type a place or add a screenshot first.'; return; }
  busy = true; $('aiGo').disabled = true; $('aiOut').innerHTML = ''; lastRaw = '';
  try {
    if (provider() === 'gemini') {
      $('aiMsg').textContent = 'Gemini is searching for the site, altitude, terrain and code wind speed… (up to a minute)';
      show(await gemAsk(prompt(q, img ? 'see the attached screenshot' : ''), img));
      return;
    }
    let imgText = '';
    if (img) {
      $('aiMsg').textContent = 'Reading the screenshot…';
      const r = await T.busy(sample('This is a screenshot from Google Maps, probably on an iPad. Read every place name, road name, label, pin title, coordinates and any other text that helps locate the pinned or centred site. Reply in one short paragraph: the coordinates if any are visible, then the most specific place you can identify, then nearby names.', { images: [img], modelTier: 'default' }));
      imgText = r.text.trim();
    }
    $('aiMsg').textContent = 'Searching the web for the site, altitude, terrain and code wind speed… (up to a minute)';
    const r1 = await T.busy(sample(prompt(q, imgText), { webSearch: true, modelTier: 'complex' }));
    let res = parseJSON(r1.text);
    if (!res) {
      $('aiMsg').textContent = 'Tidying the AI answer into data…';
      lastRaw = r1.text;
      const r2 = await T.busy(sample(`Convert the research notes below into JSON only. No prose, no code fence, start with { and end with }. Use null where a value is unknown. Keep every URL mentioned.\n${SCHEMA}\n\nResearch notes:\n${r1.text.slice(0, 12000)}`, { modelTier: 'default', cache: false }));
      res = parseJSON(r2.text);
      if (!res) { lastRaw += '\n\n---\n' + r2.text; throw Object.assign(new Error('the AI reply could not be read as data'), { code: 'parse' }); }
    }
    res.sources = [...(res.sources || []), ...((r1.sources || []).map(x => ({ title: x.title, url: x.url })))];
    show(res, imgText);
  } catch (e) {
    if (e && e.code === 'blocked' && sample) { gem.prov = 'claude'; gsave(); refresh(); }
    $('aiMsg').textContent = e && e.code === 'not_granted' ? 'The AI was not allowed. Allow it when asked, or use the manual fields below.' : e && e.code === 'rate_limited' ? 'The AI is busy (rate limit). Wait a minute and try again.' : 'The AI could not answer: ' + (e && e.message || e) + (lastRaw ? '. Its raw answer is below; try again or add more detail.' : '');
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
  S.setSite(+r.lat, +r.lng); S.centerOn(6);
  if (r.altitude_m != null && isFinite(r.altitude_m)) { $('alt').value = Math.round(r.altitude_m); }
  const w = r.wind || {};
  if (w.value > 0) { $('na').value = S.NA[S.site.country] ? $('na').value : 'other'; if (!S.NA[S.site.country]) { $('gust').value = w.value; $('gtype').value = w.type === 'gust' ? 'gust' : 'mean'; $('gust').dataset.touched = 1; } }
  S.naUI(); S.calcV();
  const sec = r.sectors || {}, dirs = [0, 90, 180, 270];
  const terr = dirs.map(d => { const s = sectorFor(S.bearing(d)), o = sec[s] || {}; return { d, s, cat: CATS.includes(String(o.cat)) ? String(o.cat) : '', land: o.land || '' }; });
  const srcs = (r.sources || []).filter(x => /^https?:\/\//.test(x.url || '')).slice(0, 8);
  $('aiMsg').innerHTML = `<b style="color:#0d7a3a">Site placed from the AI result.</b> Check the marker, then press <b>Use these terrains</b> and <b>Apply to the building</b>.`;
  $('aiOut').innerHTML = `<div class="aires">
    <b>${esc(r.place)}</b><span class="flag">VERIFY</span><br>
    ${(+r.lat).toFixed(5)}, ${(+r.lng).toFixed(5)}, ${esc(r.country)}<br><span class="note">${esc(r.coord_source)}</span><br>
    Altitude: <b>${r.altitude_m != null ? Math.round(r.altitude_m) + ' m' : 'not found'}</b> <span class="note">${esc(r.altitude_source)}</span><br>
    <b>Wind:</b> ${w.value > 0 ? `<b>${esc(w.value)} m/s</b> ${w.type === 'gust' ? '3-second gust' : '10-minute mean'}` : 'no code value found'}; ${esc(w.code)} ${w.zone ? '(' + esc(w.zone) + ')' : ''}<br><span class="note">${esc(w.basis)} ${esc(w.note)}</span><br>
    <b>Terrain per direction</b> (building orientation from the terrain card):<br>
    ${terr.map(t => `θ ${t.d}° from ${t.s}: <b>${esc(t.cat || '?')}</b> <span class="note">${esc(t.land)}</span>`).join('<br>')}<br>
    <button type="button" class="btn ghost" id="aiTerr" style="margin-top:6px">Use these terrains</button>
    ${r.warnings ? `<p class="note">${esc(r.warnings)}</p>` : ''}
    ${srcs.length ? '<p class="note" style="margin:6px 0 0">Sources:<br>' + srcs.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title || x.url)}</a>`).join('<br>') + '</p>' : ''}
    <p class="note" style="margin:6px 0 0">AI answers can be wrong. Check the position on Google Maps and the wind value in the code before design.</p></div>`;
  $('aiTerr').onclick = () => { const o = {}; terr.forEach(t => { if (t.cat) o[t.d] = t.cat; }); S.setDirCats(o); $('aiTerr').textContent = 'Terrains set ✓'; };
  S.save();
}
$('aiGo').onclick = run;
}
