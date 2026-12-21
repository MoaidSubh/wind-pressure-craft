# Wind_Action_Steel_Build_I

Web app for wind actions on clear-span pre-engineered steel buildings (PEB) to EN 1991-1-4: site and wind speed, terrain per direction, zone pressures in 3D, member loads and STAAD/Robot export.

Plain HTML and JavaScript, no build step. Open `index.html` from any static host (GitHub Pages). It is a PWA (`manifest.json`, `sw.js`), so it can be added to the Home Screen and later wrapped as an iPhone or Android app.

The top bar (`ai-shell.js`, `ai-shell.css`, started in `shell-init.js`) holds the AI connections, registration, Info, About and Exit. The app's own code calls AI only through `AIShell.ask()` and never holds a key. `ai-shell.js` was extended for this app with image input (`images`), web search (`webSearch`) and `lastInfo()` (which AI and model answered).

Developer: Dr.-Eng. Moaid Subh.
