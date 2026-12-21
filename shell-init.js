// Start-up of the app shell (ai-shell.js): top bar, AI connections, registration, Info, About, Exit.
// Runs after all app scripts have loaded, so the version comes from app.js (WT.version).
(function () {
  const APP = 'Wind_Action_Steel_Build_I';
  const INFO = `INFO – ${APP}

What the app does
Wind loads on a clear-span pre-engineered steel building (PEB) with a gable roof, to Eurocode EN 1991-1-4. The pressures are always calculated to Eurocode; the basic wind speed can come from a weather record, from any country's code, or from your own value.

How to use it
1. Start: type the building width (span), length, eave height and roof slope.
2. Site: press Locate the building and tap the map (or search, type coordinates, use your location or the AI). Turn and move the building until it sits right, then press Accept location.
3. Wind speed: tick one of three – the weather record (ERA5, press Compute), the code of the country, or a custom value.
4. Terrain: set the terrain category for each wind direction, by hand or with "AI terrain from satellite image".
5. Pressures: the 3D view shows the zone pressures and arrows for each wind direction, both roof cases and both internal pressures.
6. Member loads: frames, wind columns, purlins and girts with their tributary strips, line loads, reactions and moments, and export to STAAD.Pro / ETABS (.std) and Robot (.str).

AI
AI is only used to help find site data (place, terrain, code wind value). Choose the AI in the menu Activate. Without AI the whole app still works: you type these values yourself.

Always check the results before design. AI answers can be wrong.`;
  const ABOUT = `ABOUT

${APP}
Wind actions on steel buildings, EN 1991-1-4
Developer: Dr.-Eng. Moaid Subh
Contact: software.dr.subh@gmail.com
Web: https://moaidsubh.github.io/wind-pressure-craft/`;

  // The Gemini key the app saved before the shell existed (localStorage 'wt-gemini', JSON {key, model}).
  let old = {};
  try { old = JSON.parse(localStorage.getItem('wt-gemini') || 'null') || {}; } catch (e) { old = {}; }

  function start() {
    const ver = (window.WT && WT.version) || '';
    AIShell.init({
      mount: '#shell',
      appName: APP,
      version: ver ? 'v' + ver : '',
      subtitle: 'Dr.-Eng. Moaid Subh',
      author: 'Dr.-Eng. Moaid Subh',
      authorEmail: 'software.dr.subh@gmail.com',
      infoText: INFO,
      aboutText: ABOUT + (ver ? `\nVersion ${ver}` : ''),
      storagePrefix: 'pebwt.',
      remindRegistration: true,
      legacyGeminiKey: () => old.key || '',
      legacyGeminiModel: old.model || 'gemini-2.5-flash',
      onExit: null
    });
    // One-time handover done: drop the old copy so a key removed in Activate does not come back.
    if (old.key) try { localStorage.removeItem('wt-gemini'); } catch (e) { /* ignore */ }
    // The author's logo at the left of the top bar.
    const head = document.querySelector('.shell-header');
    if (head) {
      const img = document.createElement('img');
      img.src = 'icons/logo.png'; img.alt = 'Subh Engineering logo'; img.className = 'shell-logo';
      head.prepend(img);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
