// Site wind speed from the ERA5 weather record (Open-Meteo archive API), shown next to the code value.
// Method: annual maxima of daily max 10 m wind (hourly values) and of daily max 10 m gust, 1940 to last full year;
// Gumbel fit by the method of moments; 50-year value (annual probability of exceedance 0.02, as v_b,0 in EN 1991-1-4).
// Conversions to a 10-minute mean at 10 m: hourly mean x 1.05, 3-second gust / 1.43 (open terrain).
{
const $ = id => document.getElementById(id), S = window.SITE, T = window.WT;
const H2M = 1.05, G2M = 1.43, Y50 = -Math.log(-Math.log(1 - 1 / 50)); // 3.902
T.era = null;

function gumbel(x) {
  const n = x.length, m = x.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
  const a = sd * Math.sqrt(6) / Math.PI, u = m - 0.5772 * a;
  const v50 = u + a * Y50, K = (Y50 - 0.5772) * Math.sqrt(6) / Math.PI;
  const se = sd / Math.sqrt(n) * Math.sqrt(1 + 1.1396 * K + 1.1 * K * K);
  return { n, m, sd, a, u, v50, lo: v50 - 1.645 * se, hi: v50 + 1.645 * se };
}

async function compute() {
  const site = S.site, msg = $('eraMsg');
  if (site.lat == null) { msg.innerHTML = '<b style="color:#c4124f">Set the site first (map or coordinates).</b>'; return; }
  if (window.claude) { msg.innerHTML = '<b style="color:#c4124f">The weather record can only be read when the app runs from its own web address, not inside Claude.</b>'; return; }
  const lat = site.lat, lng = site.lng, y1 = new Date().getUTCFullYear() - 1;
  $('eraGo').disabled = true; msg.textContent = 'Reading 85 years of hourly wind for this site… (about 10 seconds)';
  try {
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&start_date=1940-01-01&end_date=${y1}-12-31&daily=wind_speed_10m_max,wind_gusts_10m_max&wind_speed_unit=ms&timezone=GMT&models=era5`;
    const r = await fetch(url), j = await r.json();
    if (!r.ok || !j.daily) throw new Error(j.reason || ('service answered ' + r.status));
    const d = j.daily, Y = {};
    d.time.forEach((t, i) => {
      const y = +t.slice(0, 4), w = d.wind_speed_10m_max[i], g = d.wind_gusts_10m_max[i];
      const o = Y[y] || (Y[y] = { w: -1, g: -1, wd: '', gd: '', days: 0 });
      if (w != null) { o.days++; if (w > o.w) { o.w = w; o.wd = t; } }
      if (g != null && g > o.g) { o.g = g; o.gd = t; }
    });
    const yrs = Object.keys(Y).map(Number).filter(y => Y[y].days >= 330 && Y[y].w > 0 && Y[y].g > 0).sort((a, b) => a - b);
    if (yrs.length < 20) throw new Error('only ' + yrs.length + ' complete years in the record');
    const W = gumbel(yrs.map(y => Y[y].w)), G = gumbel(yrs.map(y => Y[y].g));
    const vbW = W.v50 * H2M, vbG = G.v50 / G2M, vb = Math.max(vbW, vbG);
    const top = [...yrs].sort((a, b) => Y[b].g - Y[a].g).slice(0, 5);
    T.era = { ok: true, lat, lng, vb, vbW, vbG, W, G, n: yrs.length, y0: yrs[0], y1: yrs[yrs.length - 1], gridElev: j.elevation, top, Y };
    msg.textContent = '';
    render(); S.calcV(); S.save && S.save();
  } catch (e) {
    T.era = null; msg.innerHTML = `<b style="color:#c4124f">Could not read the weather record: ${String(e.message).replace(/</g, '&lt;')}.</b> Check the internet connection and try again in a minute.`;
  } finally { $('eraGo').disabled = false; }
}

function render() {
  const E = T.era; if (!E) { $('eraOut').innerHTML = ''; return; }
  const f = (x, k = 1) => x.toFixed(k), alt = parseFloat($('alt').value) || 0;
  $('eraOut').innerHTML = `
  <details class="note" style="margin-top:6px"><summary>How the weather record value is worked out</summary>
  <table class="eratab">
    <tr><td>Record (ERA5 reanalysis via Open-Meteo)</td><td>${E.y0} to ${E.y1}, ${E.n} years</td></tr>
    <tr><td>Mean of annual maximum hourly wind</td><td>${f(E.W.m)} m/s</td></tr>
    <tr><td>Gumbel fit: mode u, dispersion 1/a</td><td>${f(E.W.u, 2)}, ${f(E.W.a, 2)} m/s</td></tr>
    <tr><td>50-year hourly wind (90% range)</td><td>${f(E.W.v50)} m/s (${f(E.W.lo)} to ${f(E.W.hi)})</td></tr>
    <tr><td>× 1.05 hourly to 10-minute mean</td><td>${f(E.vbW, 2)} m/s</td></tr>
    <tr><td>50-year 3-second gust (90% range)</td><td>${f(E.G.v50)} m/s (${f(E.G.lo)} to ${f(E.G.hi)})</td></tr>
    <tr><td>÷ 1.43 gust to 10-minute mean</td><td>${f(E.vbG, 2)} m/s</td></tr>
    <tr><td><b>Weather record v<sub>b,0</sub> (larger of the two)</b></td><td>${f(E.vb, 2)} m/s</td></tr>
    <tr><td>Strongest years (gust)</td><td>${E.top.map(y => `${y}: ${f(E.Y[y].g)}`).join(', ')}</td></tr>
    <tr><td>Grid cell height / site altitude</td><td>${Math.round(E.gridElev)} m / ${Math.round(alt)} m</td></tr>
  </table>
  50-year value from the Gumbel distribution fitted by moments: v = u + y/a with y = −ln(−ln 0.98) = 3.902. ERA5 averages the wind over a 30 km grid cell and smooths short, local storms (thunderstorm downbursts, gap and downslope winds), so it tends to read 10 to 20% low on hills, ridges, valleys and coasts. Treat it as a check on the code value, not a replacement for it.</details>`;
}

T.eraCompare = (vCode, E) => {
  const box = $('eraCmp');
  if (!E) { box.innerHTML = ''; $('eraOut').innerHTML = ''; return; }
  if (!$('eraOut').innerHTML) render();
  const d = vCode ? (vCode - E.vb) / E.vb * 100 : null;
  let verdict = '';
  if (d == null) verdict = 'Enter the code value above to compare.';
  else if (d >= 0) verdict = `<b style="color:#0d7a3a">The code value is ${d.toFixed(0)}% above the weather record: it covers the record.</b>`;
  else if (d > -10) verdict = `<b style="color:#a76a00">The code value is ${(-d).toFixed(0)}% below the weather record. Check the code zone for this site.</b>`;
  else verdict = `<b style="color:#c4124f">The code value is ${(-d).toFixed(0)}% below the weather record. Check the code zone and consider the higher value.</b>`;
  box.innerHTML = `<div class="cmp2"><div><span>Code value v<sub>b,0</sub></span><b>${vCode ? vCode.toFixed(2) + ' m/s' : '–'}</b></div><div><span>Weather record v<sub>b,0</sub> (ERA5, 50-year)</span><b>${E.vb.toFixed(2)} m/s</b><span>90% range ${(E.vbW >= E.vbG ? E.W.lo * H2M : E.G.lo / G2M).toFixed(1)} to ${(E.vbW >= E.vbG ? E.W.hi * H2M : E.G.hi / G2M).toFixed(1)} m/s</span></div></div><p class="note" style="margin:0">${verdict}</p>`;
};

$('eraGo').onclick = compute;
}
