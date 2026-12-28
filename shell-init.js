// Start-up of the app shell (ai-shell.js): top bar, AI connections, registration, Info, About, Exit.
// Runs after all app scripts have loaded, so the version comes from app.js (WT.version).
(function () {
  const APP = 'Wind_Action_Steel_Build_I';
  const INFO = `INFO – ${APP}

What the app does
Wind loads on a clear-span pre-engineered steel building (PEB) with a gable roof, to Eurocode EN 1991-1-4. The pressures are always calculated to Eurocode; the basic wind speed can come from a weather record, from any country's code, or from your own value.

How to use it
1. Start: type the building width (span), length, eave height and roof slope, then the structure layout as spacing lists (frame bays, end wall left and right column bays, purlins, girts; 8*6 means eight bays of 6 m) and the member depths. Then choose the sheeting of the roof and of each wall, a concrete or block part of a wall, the purlin section, the sag rods and the X-bracing. The length and width are worked out from the bays. The 3D view and four drawings show the geometry at once.
2. Site: press Locate the building and tap the map (or search, type coordinates, use your location or the AI). Turn and move the building until it sits right, then press Accept location.
3. Wind speed: tick one of three – the weather record (ERA5, press Compute), the code of the country, or a custom value.
4. Terrain: set the terrain category for each wind direction, by hand or with "AI terrain from satellite image".
5. Pressures: the 3D view shows the zone pressures and arrows for each wind direction, both roof cases and both internal pressures.
6. Member loads: frames, wind columns, purlins and girts with their tributary strips, line loads, reactions and moments, and export to STAAD.Pro / ETABS (.std) and Robot (.str). Purlin file writes the selected purlin for the app Robot Steel Building Purlin Pipe.

Projects
Press the 📁 Project manager button at the top; the Start page shows the open project, its file and its location. New project: type a name, then choose a folder; the app keeps all your inputs in the file <name>.wasb.json in that folder. Save writes the file again (● means changes not saved), Save as… makes a copy with a new name or folder, Open project reads a project back (look for the file ending .wasb.json), and Close project clears the app for the next one. When a project folder is open, exports (.std, .str) are saved in the same folder.
On a computer (Chrome or Edge) and in the Android app the app writes straight into the folder. On iPhone and iPad (and browsers without folder access) the project is kept in the app's own storage on the device, so Save is instant with no questions; Project manager › Copy to Files puts a copy in the Files app. Open project lists the projects kept in the app, or opens a .wasb.json file from Files. Tip: add the app to the Home Screen so Safari keeps its storage. Keys for AI and Google Maps are never put in a project file.

AI
AI is only used to help find site data (place, terrain, code wind value). Choose the AI in the menu Activate. Without AI the whole app still works: you type these values yourself.

Google Maps
Optional: Activate › Google Maps key. Without it the Site page uses a free satellite map.

What this version covers
- Symmetric gable (duopitch) roofs; a pitch under 5° is treated as a flat roof (Table 7.2). Wind from four directions: 0° on the side wall left, 90° on the end wall left (grid 1), 180° on the side wall right, 270° on the end wall right.
- cpe,10 values for frames and large areas. Cladding and fixings need cpe,1, which is not included yet.
- The reference height is the ridge height for every face, which is slightly conservative for walls.
- Internal pressure cpi +0.2 or −0.3. Dominant openings are not modelled yet.
- Purlins, girts and wind columns are treated as simply supported single spans. In an end bay the span of purlins and side wall girts is the grid spacing less the girt depth and half the flange width of the end frame rafter.
- Grid lines: 1, 2, 3 … for the frames, A, B, C … for the columns across the width, starting at the corner of side wall left and end wall left.
- Export writes the selected member with centrelines set inside the cladding skin. STAAD.Pro and ETABS read the .std file; the Robot .str file is a first version.

Phone and tablet apps
- iPhone / iPad: open the app link in Safari, tap Share, then Add to Home Screen.
- Android: download the app from https://github.com/MoaidSubh/wind-pressure-craft/releases/latest/download/Wind_Action_Steel_Build_I.apk, open it and allow the install when Android asks.

Always check the results before design. AI answers can be wrong.`;
  const ABOUT = `ABOUT

${APP}
Wind actions on steel buildings, EN 1991-1-4
Developer: Dr.-Eng. Moaid Subh
Professor for Steel and composite structures - Damascus University
Contact: software.dr.subh@gmail.com
Web: https://moaidsubh.github.io/wind-pressure-craft/`;

  // The Gemini key the app saved before the shell existed (localStorage 'wt-gemini', JSON {key, model}).
  let old = {};
  try { old = JSON.parse(localStorage.getItem('wt-gemini') || 'null') || {}; } catch (e) { old = {}; }


  // Google Maps key (map on the Site page). Kept in this browser only ('wt-gmaps'), like the AI keys.
  const GMK = 'wt-gmaps';
  const gget = () => { try { return localStorage.getItem(GMK) || ''; } catch (e) { return ''; } };
  function mapsWindow() {
    const mk = (tag, props, kids) => { const e = Object.assign(document.createElement(tag), props || {}); (kids || []).forEach(k => e.append(k)); return e; };
    const status = mk('div', { className: 'status' });
    const show = () => { const k = gget(); status.textContent = k ? `Google Maps key saved on this device (…${k.slice(-4)}). The Site page uses Google Maps.` : 'No key saved: the Site page uses the free satellite map (Esri imagery, OpenStreetMap search).'; };
    const input = mk('input', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: 'Paste your Google Maps key here' });
    const paste = AIShell.button('Paste', async () => { try { input.value = (await navigator.clipboard.readText()).trim(); } catch (e) { AIShell.message('Paste', 'The browser did not allow reading the clipboard. Tap and hold in the box, then choose Paste.', 'warn'); } }, 'light');
    const showC = mk('input', { type: 'checkbox' }); showC.onchange = () => { input.type = showC.checked ? 'text' : 'password'; };
    const link = mk('a', { href: 'https://console.cloud.google.com/google/maps-apis/credentials', target: '_blank', rel: 'noopener', textContent: 'Google Cloud Console' });
    show();
    AIShell.window('Google Maps key', [
      mk('p', { textContent: 'Optional. Without a key the Site page uses a free satellite map. With your own Google Maps key it uses Google Maps. The key needs Maps JavaScript API, Geocoding API and Elevation API turned on. Limit it to this app\'s web address.' }),
      mk('p', {}, ['Get it here: ', link]),
      status,
      mk('label', { textContent: 'Key' }),
      mk('div', { className: 'row' }, [input, paste]),
      mk('label', { className: 'check' }, [showC, 'Show characters'])
    ], [
      ['Save', async () => {
        const k = input.value.trim();
        if (!k) { AIShell.message('Google Maps key', 'The box is empty. Paste your key first.', 'warn'); return true; }
        if (/^sk-/.test(k)) { AIShell.message('Google Maps key', 'This is an OpenAI or Anthropic key. A Google Maps key comes from the Google Cloud Console (it normally starts with AIza).', 'warn'); return true; }
        if (k.length < 30) { AIShell.message('Google Maps key', 'The key looks too short. Copy the whole key.', 'warn'); return true; }
        try { localStorage.setItem(GMK, k); } catch (e) { /* ignore */ }
        input.value = ''; show();
        AIShell.message('Google Maps key', 'Saved on this device. Reload the app to switch the Site page to Google Maps.', 'ok');
        return true;
      }, 'orange'],
      ['Remove', async () => {
        if (!gget()) { AIShell.message('Remove', 'No Google Maps key is saved.', 'warn'); return true; }
        try { localStorage.removeItem(GMK); } catch (e) { /* ignore */ }
        show(); AIShell.message('Remove', 'Removed. Reload the app to switch the Site page back to the free map.', 'ok');
        return true;
      }, 'muted'],
      ['Reload now', () => { location.reload(); return true; }, 'light'],
      ['|'], ['Done', null, 'dark']
    ]);
  }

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
      onExit: null,
      menuExtras: [{ label: 'Google Maps key (map on the Site page)…', onClick: mapsWindow }]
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
