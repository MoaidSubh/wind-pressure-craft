// AI look-up of the wind speed in a national or named code (the AI connection chosen in the shell, with web search).
// With no code name typed, the AI first finds the official wind code of the site's country, then its value for the site.
// Codes that give a wind pressure (for example Russia SP 20.13330, w0 in kPa) are converted to a speed.
{
const $ = id => document.getElementById(id), S = window.SITE, T = window.WT;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toMs = (x, u) => /mph/i.test(u) ? x * 0.44704 : /km/i.test(u) ? x / 3.6 : /kn/i.test(u) ? x * 0.514444 : x;
const toPa = (x, u) => /kpa|kn\/m/i.test(u) ? x * 1000 : /kgf|kg\/m/i.test(u) ? x * 9.80665 : /psf|lb/i.test(u) ? x * 47.88 : x;
const userCode = () => !!$('cname').dataset.touched && $('cname').value.trim();

T.codeAiUI = () => {
  const c = S.site.country;
  $('cAi').textContent = userCode() ? 'Find the value in this code with AI' : c ? `Find the wind code of ${c} with AI` : 'Find the value with AI';
};

async function run() {
  const out = $('cAiOut'), site = S.site, named = userCode();
  if (!named && !site.country) { out.innerHTML = '<b style="color:#c4124f">Place the site first, or type a code name.</b>'; return; }
  if (!window.AIX || !AIX.has()) { AIShell.message('No AI connection', 'This step needs an AI connection. Open the menu Activate at the top and set up one connection (Gemini free tier works). The rest of the app works without AI.', 'warn'); return; }
  const where = site.lat != null ? `${site.country || 'unknown country'}, latitude ${site.lat.toFixed(4)}, longitude ${site.lng.toFixed(4)}` : 'not given';
  const task = named
    ? `Code named by the engineer: "${named}". Use only this code.`
    : `Find the official national code or standard of ${site.country} that gives the design wind speed or wind pressure (its wind map, wind regions or city table), in its current edition.`;
  const prompt = `A structural engineer designs a building to Eurocode EN 1991-1-4 and needs the basic wind speed for the site from a local code.
Site: ${where}
${task}
Search the web (also in the country's own language) and find what that code gives for this site: read the wind map region, zone or nearest city.
Some codes give a wind speed, others a wind pressure (for example Russia SP 20.13330 gives w0 in kPa by wind region). Report what the code gives.
If you cannot find a value that really comes from such a code, set "found" to false. Do not guess and do not fall back to another country's code.
Reply with JSON only:
{"found":true|false,"code":"full name and edition","quantity":"speed|pressure","value":number|null,"unit":"m/s|km/h|mph|kPa|Pa|kgf/m2","averaging":"for a speed: 10-minute mean, 3-second gust, 2-minute mean, hourly mean...","speed_from_pressure":"for a pressure: the code's own formula linking it to a wind speed, if any, e.g. w0 = 0.43 v50^2 (Pa, m/s)","equivalent_speed_ms":number|null,"height_m":number|null,"return_period_years":number|null,"zone":"region, zone or city used","note":"how sure you are and what to check","sources":[{"title":"","url":"https://..."}]}`;
  $('cAi').disabled = true; out.textContent = named ? 'The AI is searching the code…' : `The AI is looking for the wind code of ${site.country}… (up to a minute)`;
  try {
    const r = await AIX.ask(prompt);
    const src = (r.sources || []).filter(x => x && x.url).slice(0, 5).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title || x.url)}</a>`).join('<br>') + `<br><span class="note">Answered by ${esc(r.ai)}.</span>`;
    const val = parseFloat(r.value);
    if (r.code && !named) { $('cname').value = r.code; }
    if (!r.found || !(val > 0)) {
      out.innerHTML = `<b style="color:#c4124f">No relevant value found${named ? ` in "${esc(named)}"` : ` in a code of ${esc(site.country)}`}.</b> ${esc(r.note || '')} Use the weather record or type the value yourself.${src ? '<br>' + src : ''}`;
      return;
    }
    let ms, type, conv = '';
    if (r.quantity === 'pressure' || /pa|kgf|psf/i.test(r.unit || '')) {
      const pa = toPa(val, r.unit || 'kPa'), eq = parseFloat(r.equivalent_speed_ms);
      if (eq > 0) { ms = eq; conv = `Pressure ${esc(val)} ${esc(r.unit)} turned into a speed with the code's own relation (${esc(r.speed_from_pressure || 'as given')}): ${eq.toFixed(1)} m/s.`; }
      else { ms = Math.sqrt(2 * pa / 1.25); conv = `Pressure ${esc(val)} ${esc(r.unit)} = ${pa.toFixed(0)} Pa turned into a speed with q = ½ × 1.25 kg/m³ × v²: v = ${ms.toFixed(1)} m/s.`; }
      type = 'mean';
    } else {
      ms = toMs(val, r.unit || 'm/s');
      type = /gust|3.?s|2.?s/i.test((r.averaging || '') + ' ' + (r.type || '')) ? 'gust' : 'mean';
    }
    S.setCodeValue(ms, type);
    if (!named) { $('cname').dataset.touched = 1; T.codeAiUI(); }
    const rp = +r.return_period_years;
    out.innerHTML = `<b style="color:#0d7a3a">Found: ${esc(val)} ${esc(r.unit || 'm/s')}${r.averaging && r.quantity !== 'pressure' ? ' (' + esc(r.averaging) + ')' : ''}</b> → ${S.showV(ms)} ${type === 'gust' ? 'gust, divided by 1.43 below' : '10-minute mean'}, filled in below.<br>
      ${esc(r.code || named)}${r.zone ? ', ' + esc(r.zone) : ''}${r.height_m ? ', at ' + esc(r.height_m) + ' m' : ''}${rp ? ', ' + rp + '-year return period' : ''}.<br>
      ${conv ? conv + '<br>' : ''}
      ${rp && rp !== 50 ? '<b style="color:#a76a00">Not a 50-year value: EN 1991-1-4 needs 50 years. Check the conversion.</b><br>' : ''}
      ${/2.?min|hour/i.test(r.averaging || '') ? '<b style="color:#a76a00">Not a 10-minute mean: check the averaging time.</b><br>' : ''}
      ${esc(r.note || '')}${src ? '<br>Sources:<br>' + src : ''}<br><i>Found by AI: check it in the code before design.</i>`;
  } catch (e) { out.innerHTML = `<b style="color:#c4124f">${esc(e.message)}</b>`; }
  finally { $('cAi').disabled = false; }
}
$('cAi').onclick = run;
$('cname').addEventListener('input', () => T.codeAiUI());
T.codeAiUI();
}
