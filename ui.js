// Friendly-use helpers: an hourglass while the app waits, and explanations moved into pop-up windows.
{
const T = window.WT;
// ---------- hourglass while waiting ----------
const busy = document.createElement('div');
busy.id = 'busy'; busy.hidden = true; busy.setAttribute('role', 'status');
busy.innerHTML = '<span class="hg" aria-hidden="true">⏳</span><span>Working, please wait…</span>';
document.body.appendChild(busy);
let n = 0;
const on = () => { n++; busy.hidden = false; document.body.classList.add('isbusy'); };
const off = () => { n = Math.max(0, n - 1); if (!n) { busy.hidden = true; document.body.classList.remove('isbusy'); } };
T.busy = p => { on(); return Promise.resolve(p).finally(off); };
const f0 = window.fetch.bind(window);
window.fetch = (...a) => T.busy(f0(...a)); // search, altitude, weather record, AI

// ---------- building dimensions on the Start page, mirrored with the Pressures form and kept on this device ----------
{
  const $ = id => document.getElementById(id), pairs = [['sB', 'B'], ['sL', 'L'], ['sHe', 'he'], ['sAl', 'alpha']];
  try { const b = JSON.parse(localStorage.getItem('wt-bldg') || 'null'); if (b) { pairs.forEach(([, id]) => { if (b[id] != null) $(id).value = b[id]; }); T.update(); } } catch (e) {}
  if (window.LD) LD.dims(); // width and length always follow the bay lists
  const keep = () => { try { localStorage.setItem('wt-bldg', JSON.stringify(Object.fromEntries(pairs.map(([, id]) => [id, $(id).value])))); } catch (e) {} };
  pairs.forEach(([s, id]) => {
    $(s).value = $(id).value;
    $(s).addEventListener('input', () => { $(id).value = $(s).value; $(id).dispatchEvent(new Event('input', { bubbles: true })); keep(); });
    $(id).addEventListener('input', () => { if ($(s).value !== $(id).value) $(s).value = $(id).value; keep(); });
  });
}

// ---------- new version check (GitHub Pages caches pages for about 10 minutes) ----------
async function checkVersion() {
  try {
    const r = await f0('version.json?t=' + Date.now(), { cache: 'no-store' }), j = await r.json();
    if (j.version && j.version !== T.version && !document.getElementById('newver')) {
      const d = document.createElement('div'); d.id = 'newver';
      d.innerHTML = `New version ${j.version} is ready. <button class="btn" type="button">Reload</button>`;
      d.querySelector('button').onclick = () => { const u = new URL(location.href); u.searchParams.set('v', j.version); location.replace(u.toString()); };
      document.body.appendChild(d);
    }
  } catch (e) {}
}
if (!window.claude && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (!window.claude) { checkVersion(); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); }); }

// ---------- explanations in pop-up windows ----------
const dlg = document.createElement('dialog');
dlg.className = 'info';
dlg.innerHTML = '<h3></h3><div class="ib"></div><form method="dialog" style="text-align:right;margin-top:6px"><button class="btn">Close</button></form>';
document.body.appendChild(dlg);
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
function open(title, html, colour) {
  dlg.style.setProperty('--g', colour || '');
  dlg.querySelector('h3').textContent = title; dlg.querySelector('.ib').innerHTML = html;
  dlg.showModal();
}
// Any button with data-info="templateId" opens that template's text in the same pop-up.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-info]'); if (!b) return;
  const t = document.getElementById(b.dataset.info); if (!t) return;
  open(t.dataset.title || 'About this', t.innerHTML, '#2fbf71');
});
// Static explanation paragraphs (no id, not a status line, no controls inside) leave the card;
// an ⓘ button next to the card's title opens them.
const cards = [...document.querySelectorAll('.grp')].reverse(); // inner groups first
for (const card of cards) {
  const ps = [...card.querySelectorAll('p')].filter(p => !p.id && !p.getAttribute('role') && !p.dataset.moved && !p.closest('details, .lmpick, .hero, #aiOut, #eraOut, #tAiOut, #tSugOut') && !p.querySelector('[id], input, select, button') && p.textContent.trim().length > 60 && p.closest('.grp') === card);
  if (!ps.length) continue;
  const head = card.querySelector('.gt');
  const title = head ? head.childNodes[0].textContent.trim() : 'About this';
  const html = ps.map(p => `<p>${p.innerHTML}</p>`).join('');
  ps.forEach(p => { p.dataset.moved = 1; p.remove(); });
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'ibtn'; b.textContent = 'i'; b.title = 'Explain'; b.setAttribute('aria-label', 'Explain: ' + title);
  b.onclick = () => open(title, html, getComputedStyle(card).getPropertyValue('--g'));
  if (head) head.appendChild(b); else card.prepend(b);
}
}
