// Look up the basic wind speed for the site in a code the engineer names (Gemini with Google Search).
{
const $ = id => document.getElementById(id), S = window.SITE;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toMs = (x, u) => /mph/i.test(u) ? x * 0.44704 : /km/i.test(u) ? x / 3.6 : /kn/i.test(u) ? x * 0.514444 : x;

async function run() {
  const out = $('cAiOut'), code = $('cname').value.trim(), site = S.site;
  if (!code) { out.innerHTML = '<b style="color:#c4124f">Type the code name first.</b>'; return; }
  if (!window.AIX || !AIX.hasGemini()) { out.innerHTML = '<b style="color:#c4124f">Add your Gemini API key on the Start page (AI activation) first.</b>'; return; }
  const where = site.lat != null ? `${site.country || 'unknown country'}, latitude ${site.lat.toFixed(4)}, longitude ${site.lng.toFixed(4)}` : 'not given';
  const prompt = `A structural engineer needs the basic (design) wind speed for a building site from a specific code.
Code named by the engineer: "${code}"
Site: ${where}
Search the web for this code and find the basic wind speed it gives for this site (from its table, zone map or city list). Use the nearest city or zone in that code if the site itself is not listed.
If you cannot find a value that really comes from this code, say so: set "found" to false. Do not guess and do not use a different code.
Reply with JSON only:
{"found":true|false,"code":"full name and edition of the code you used","value":number|null,"unit":"m/s|km/h|mph","type":"mean|gust","averaging":"for example 10-minute mean, 3-second gust, hourly mean","height_m":number|null,"return_period_years":number|null,"zone":"zone, table row or city used","note":"how sure you are and what the engineer should check","sources":[{"title":"","url":"https://..."}]}`;
  $('cAi').disabled = true; out.textContent = 'The AI is searching the code… (up to a minute)';
  try {
    const r = await AIX.ask(prompt);
    const src = (r.sources || []).filter(x => x && x.url).slice(0, 5).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title || x.url)}</a>`).join('<br>');
    const val = parseFloat(r.value);
    if (!r.found || !(val > 0)) {
      out.innerHTML = `<b style="color:#c4124f">No relevant value found in "${esc(code)}".</b> ${esc(r.note || '')} Type the value from the code yourself.${src ? '<br>' + src : ''}`;
      return;
    }
    const ms = toMs(val, r.unit || 'm/s'), type = /gust|3.?s/i.test(r.type + ' ' + r.averaging) ? 'gust' : 'mean';
    S.setCodeValue(ms, type);
    out.innerHTML = `<b style="color:#0d7a3a">Found: ${esc(val)} ${esc(r.unit || 'm/s')} (${esc(r.averaging || (type === 'gust' ? '3-second gust' : '10-minute mean'))})</b> = ${S.showV(ms)}, filled in below.<br>
      ${esc(r.code || code)}${r.zone ? ', ' + esc(r.zone) : ''}${r.height_m ? ', at ' + esc(r.height_m) + ' m' : ''}${r.return_period_years ? ', ' + esc(r.return_period_years) + '-year return period' : ''}.<br>
      ${r.return_period_years && +r.return_period_years !== 50 ? '<b style="color:#a76a00">Not a 50-year value: EN 1991-1-4 needs 50 years, so check the conversion in the code.</b><br>' : ''}
      ${esc(r.note || '')}${src ? '<br>Sources:<br>' + src : ''}<br><i>Found by AI: check it in the code before design.</i>`;
  } catch (e) { out.innerHTML = `<b style="color:#c4124f">${esc(e.message)}</b>`; }
  finally { $('cAi').disabled = false; }
}
$('cAi').onclick = run;
}
