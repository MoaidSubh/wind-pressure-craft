// Terrain category per wind direction from a satellite image around the site, read by Gemini (user's key).
// The image is Esri World Imagery at zoom 14, about 5 km around the site, north up, with the four wind
// directions drawn as upwind sectors and rings at 1, 3 and 5 km. The engineer checks the image and the answer.
{
const $ = id => document.getElementById(id), S = window.SITE, T = window.WT;
const DIRS = [0, 90, 180, 270], CATS = ['0', 'I', 'II', 'III', 'IV'], COL = { 0: '#ff2e7e', 90: '#ffd400', 180: '#00e5ff', 270: '#7dff4d' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Z = 14, RKM = 5;

const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error('tile failed')); i.src = src; });

async function satImage(lat, lng) {
  const n = 256 * 2 ** Z, px = (lng + 180) / 360 * n;
  const sl = Math.sin(lat * Math.PI / 180), py = (0.5 - Math.log((1 + sl) / (1 - sl)) / (4 * Math.PI)) * n;
  const mpp = 156543.03392 * Math.cos(lat * Math.PI / 180) / 2 ** Z, R = Math.round(RKM * 1000 / mpp), W = 2 * R;
  const x0 = px - R, y0 = py - R, tx0 = Math.floor(x0 / 256), ty0 = Math.floor(y0 / 256), tx1 = Math.floor((px + R) / 256), ty1 = Math.floor((py + R) / 256);
  const c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  const jobs = [];
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++)
    jobs.push(loadImg(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${ty}/${tx}`).then(i => g.drawImage(i, tx * 256 - x0, ty * 256 - y0)));
  await Promise.all(jobs);
  // overlay: rings, upwind sectors (±45° around each wind direction), labels
  const km = 1000 / mpp; g.lineWidth = 3; g.font = `bold ${Math.round(W / 40)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const k of [1, 3, 5]) { g.strokeStyle = 'rgba(255,255,255,.85)'; g.setLineDash([10, 8]); g.beginPath(); g.arc(R, R, k * km - 2, 0, 2 * Math.PI); g.stroke(); g.setLineDash([]); g.fillStyle = '#fff'; g.fillText(k + ' km', R + 4, R - k * km + 16); }
  for (const d of DIRS) {
    const b = S.bearing(d), a = (b - 90) * Math.PI / 180;
    g.strokeStyle = COL[d]; g.lineWidth = 4;
    for (const e of [-42, 42]) { const t = (b + e - 90) * Math.PI / 180; g.beginPath(); g.moveTo(R, R); g.lineTo(R + Math.cos(t) * R, R + Math.sin(t) * R); g.stroke(); }
    const lx = R + Math.cos(a) * R * 0.78, ly = R + Math.sin(a) * R * 0.78, lab = `θ ${d}° (${S.comp(b)})`;
    g.fillStyle = 'rgba(0,0,0,.65)'; const w = g.measureText(lab).width + 16; g.fillRect(lx - w / 2, ly - W / 50, w, W / 25); g.fillStyle = COL[d]; g.fillText(lab, lx, ly);
  }
  g.fillStyle = '#ff2e7e'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(R, R, 12, 0, 2 * Math.PI); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.fillText('N ↑', W - 40, 30);
  const o = document.createElement('canvas'); o.width = o.height = 1024; o.getContext('2d').drawImage(c, 0, 0, 1024, 1024);
  const blob = await new Promise(r => o.toBlob(r, 'image/jpeg', 0.85));
  return { blob, url: o.toDataURL('image/jpeg', 0.7) };
}

function promptText() {
  const lines = DIRS.map(d => `- θ ${d}°: wind from bearing ${S.bearing(d)}° (${S.comp(S.bearing(d))}). Its upwind sector is the wedge labelled "θ ${d}°", between the two lines of that colour.`).join('\n');
  return `You are helping a structural engineer choose the EN 1991-1-4 terrain category for a building site.
The image is a satellite photo, north up, about ${2 * RKM} km across. The site is the pink dot in the centre. Dashed rings are 1, 3 and 5 km from the site.
Four wind directions are drawn as upwind sectors:
${lines}
Terrain categories (EN 1991-1-4 Table 4.1):
0 sea or coastal area exposed to the open sea; I lakes or flat, horizontal land with negligible vegetation and no obstacles; II low vegetation such as grass and isolated obstacles (trees, buildings) at least 20 obstacle heights apart; III regular cover of vegetation or buildings, or isolated obstacles less than 20 heights apart (villages, suburbs, permanent forest); IV at least 15% of the surface covered with buildings with average height over 15 m.
For each sector, look at the ground mainly within 1 to 3 km upwind, and note any change of roughness (EN 1991-1-4 Annex A.2: if in doubt, take the smoother category, which gives higher wind). Bare desert, steppe, farmland and scattered low houses are II; open flat salt flats or water are I or 0; dense villages, towns and orchards or forest are III; city centres with many tall buildings are IV.
Answer JSON only:
{"dirs":[{"theta":0,"cat":"0|I|II|III|IV","land":"what you see upwind within 3 km, short","change":"distance and type of any roughness change, or none","confidence":"high|medium|low"},{"theta":90,...},{"theta":180,...},{"theta":270,...}],"note":"anything the engineer should check on site"}`;
}

let res = null;
async function run() {
  const out = $('tAiOut'), site = S.site;
  if (site.lat == null) { out.innerHTML = '<b style="color:#c4124f">Place the site first.</b>'; return; }
  if (window.claude) { out.innerHTML = '<b style="color:#c4124f">This works only when the app runs from its own web address, not inside Claude.</b>'; return; }
  if (!window.AIX || !AIX.hasGemini()) { out.innerHTML = '<b style="color:#c4124f">Add your Gemini API key on the Start page (AI activation) first.</b> It is free from Google AI Studio.'; return; }
  $('tSugOut').innerHTML = ''; document.querySelectorAll('#terrCard .tsug').forEach(e => e.remove());
  $('tAi').disabled = true; out.textContent = 'Loading the satellite image around the site…';
  try {
    const im = await T.busy(satImage(site.lat, site.lng));
    out.innerHTML = `<img src="${im.url}" alt="Satellite image with wind sectors" style="width:100%;border-radius:10px;margin-top:6px"><p>Gemini is reading the image… (about 10 to 30 seconds)</p>`;
    const v = await AIX.vision(promptText(), im.blob);
    res = {};
    const rows = DIRS.map(d => {
      const o = (v.dirs || []).find(x => +x.theta === d) || {}, cat = CATS.includes(String(o.cat)) ? String(o.cat) : '';
      res[d] = cat;
      return `<tr><td style="color:${COL[d] === '#ffd400' ? '#a67c00' : COL[d] === '#7dff4d' ? '#2f8f00' : COL[d]}"><b>θ ${d}°</b><br>${S.comp(S.bearing(d))}</td><td><b style="font-size:18px">${esc(cat || '?')}</b></td><td>${esc(o.land)}${o.change && !/^none/i.test(o.change) ? '<br><i>' + esc(o.change) + '</i>' : ''}<br><span class="note">${esc(o.confidence || '')} confidence</span></td></tr>`;
    });
    out.innerHTML = `<img src="${im.url}" alt="Satellite image with wind sectors" style="width:100%;border-radius:10px;margin-top:6px">
      <table class="eratab tai" style="font-size:14px">${rows.join('')}</table>
      ${v.note ? `<p class="note">${esc(v.note)}</p>` : ''}
      <button type="button" class="btn" id="tAiUse" style="margin-top:6px">Use these four</button> <b id="tAiSet" style="color:#0d7a3a" hidden>Pressures and Member loads now use these, each with its own wind direction.</b>
      <p class="note">Read by Gemini from the satellite image (Esri World Imagery). Check the image yourself: AI can mistake orchards, greenhouses or shadows. You can change any direction below.</p>`;
    $('tAiUse').onclick = () => { const o = {}; DIRS.forEach(d => { if (res[d]) o[d] = res[d]; }); S.setDirCats(o); $('tAiUse').textContent = 'Set ✓'; $('tAiSet').hidden = false; };
  } catch (e) {
    out.innerHTML = `<b style="color:#c4124f">${esc(/tile failed|tainted|insecure/i.test(e.message) ? 'The satellite image could not load. Check the internet connection.' : e.message)}</b>`;
  } finally { $('tAi').disabled = false; }
}
$('tAi').onclick = run;
}
