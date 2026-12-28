// Projects: New, Open, Save, Save as and Close. A project is one file, <name>.wasb.json, in a folder the user chooses.
// The file holds every input of the app (building, structure, site, wind, terrain, member loads). It never holds AI or map keys.
// Where the browser can keep a folder (desktop Chrome/Edge, the Android app), Save writes straight into it and exports go there too.
// Elsewhere (iPhone Safari, other browsers) Save hands the file to the phone's "Save to Files" sheet or downloads it.
(() => {
  const $ = id => document.getElementById(id);
  const T = window.WT || {};
  const FORMAT = 'Wind_Action_Steel_Build_I project', EXT = '.wasb.json';
  const DATA = ['wt-bldg', 'wt-struct', 'wt-walls', 'wt-site', 'wt-bc']; // the app's own saved inputs (not wt-unit, not keys)
  const META = 'wt-proj', PEND = 'wt-proj-fields', WORK = 'wt-work';
  const WORKF = ['vb0', 'cdir', 'cseason', 'secC', 'secR', 'secG', 'secW']; // inputs no other part of the app keeps when the page is loaded again
  const SKIP = new Set(['lmQ', 'lmStep', 'lmUnit', 'lmOffE', 'lmOffN', 'aiQ', 'locIn', 'aiImg']); // search boxes and map tools
  const S = window.AIShell || {};
  const say = (t, x, k) => S.message ? S.message(t, x, k) : Promise.resolve();
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); });
    kids.forEach(c => e.append(c)); return e;
  };
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  let meta = (() => { try { return JSON.parse(ls.get(META) || 'null'); } catch (e) { return null; } })();
  if (meta && meta.kind === 'none' && meta.label && !meta.files) { meta.files = meta.label; meta.label = ''; } // v1.4.3 kept the typed path in label
  const keepMeta = () => meta ? ls.set(META, JSON.stringify(meta)) : ls.del(META);

  // ---------- where files can go ----------
  const android = () => !!(window.AndroidApp && AndroidApp.pickFolder && AndroidApp.writeInFolder);
  const desktop = () => typeof window.showDirectoryPicker === 'function' && !android();
  const canFolder = () => android() || desktop();
  const safe = n => (n || '').trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').slice(0, 80);

  // Desktop: the folder handle is kept in IndexedDB so Save works after a reload.
  const idb = (mode, fn) => new Promise((res, rej) => {
    const r = indexedDB.open('wt-project', 2);
    r.onupgradeneeded = () => { ['h', 'lib'].forEach(n => { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }); };
    r.onerror = () => rej(r.error);
    r.onsuccess = () => { const st = fn.st || 'h', tx = r.result.transaction(st, mode), q = fn(tx.objectStore(st)); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); };
  });
  // iPhone/iPad and other browsers without folder access: projects live in the app's own storage on this device
  // (Save is silent); "Copy to Files" puts a copy in the Files app.
  const inLib = fn => Object.assign(fn, { st: 'lib' });
  const libPut = (n, t) => idb('readwrite', inLib(s => s.put(t, n)));
  const libGet = n => idb('readonly', inLib(s => s.get(n)));
  const libList = () => idb('readonly', inLib(s => s.getAllKeys())).catch(() => []);
  const libDel = n => idb('readwrite', inLib(s => s.delete(n)));
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* ignore */ }
  const LIBNAME = () => (WTProject.ios ? (/iPad|Macintosh/.test(navigator.userAgent) ? 'This iPad' : 'This iPhone') : 'This device') + ' › app storage';
  const putDir = h => idb('readwrite', s => s.put(h, 'dir'));
  const getDir = () => idb('readonly', s => s.get('dir')).catch(() => null);
  async function allowed(h) {
    if (!h) return false;
    const o = { mode: 'readwrite' };
    if ((await h.queryPermission(o)) === 'granted') return true;
    return (await h.requestPermission(o)) === 'granted';
  }
  async function dirWrite(h, name, text) {
    const f = await h.getFileHandle(name, { create: true }), w = await f.createWritable();
    await w.write(text); await w.close();
  }
  // Android app: the folder picker answers through WTProject._androidFolder.
  let folderWait = null;
  const pickAndroid = () => new Promise(res => { folderWait = res; AndroidApp.pickFolder(); });

  // The folder path as text, read from the Android folder address (e.g. primary:Documents/Wind -> Phone storage/Documents/Wind).
  function androidPath(uri) {
    try {
      const id = decodeURIComponent(String(uri).split('/tree/')[1] || '').split('/document/')[0];
      const [vol, rest] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
      if (/externalstorage/.test(uri)) return (vol === 'primary' ? 'Phone storage' : 'SD card ' + vol) + (rest ? '/' + rest : '');
      if (/downloads/.test(uri)) return 'Downloads' + (rest && !/^\d+$/.test(rest) ? '/' + rest : '');
    } catch (e) { /* fall through */ }
    return AndroidApp.folderName ? AndroidApp.folderName(uri) : 'chosen folder';
  }
  async function chooseFolder() { // -> {kind, dir?, uri?, label} or null when cancelled
    if (desktop()) {
      try { const h = await showDirectoryPicker({ id: 'wt-project', mode: 'readwrite' }); return { kind: 'dir', dir: h, label: h.name }; }
      catch (e) { return null; }
    }
    if (android()) {
      const uri = await pickAndroid();
      return uri ? { kind: 'android', uri, label: androidPath(uri) } : null;
    }
    return { kind: 'none', label: '' };
  }

  // ---------- what a project holds ----------
  const fieldEls = () => [...document.querySelectorAll('.page input[id], .page select[id], .page textarea[id]')]
    .filter(e => !SKIP.has(e.id) && !e.readOnly && e.type !== 'file' && e.type !== 'radio' && e.type !== 'button');
  const valueOf = e => e.type === 'checkbox' ? e.checked : e.value;
  const readFields = () => Object.fromEntries(fieldEls().map(e => [e.id, valueOf(e)]));
  // The values written in the page itself (a new project); fields the app fills in by script are left to the app.
  const defaultFields = () => Object.fromEntries(fieldEls().filter(e => e.tagName === 'SELECT' || e.type === 'checkbox' || e.hasAttribute('value')).map(e => {
    if (e.type === 'checkbox') return [e.id, e.defaultChecked];
    if (e.tagName === 'SELECT') { const o = [...e.options].find(o => o.defaultSelected) || e.options[0]; return [e.id, o ? o.value : '']; }
    return [e.id, e.defaultValue];
  }));
  function snapshot(fields) {
    const storage = {};
    if (!fields) DATA.forEach(k => { const v = ls.get(k); if (v != null) storage[k] = v; });
    return { format: FORMAT, appVersion: T.version || '', name: meta ? meta.name : 'Untitled', location: meta ? (meta.kind === 'none' ? LIBNAME() : meta.label || '') : '', copied: meta ? meta.copied : undefined, saved: new Date().toISOString(), storage, fields: fields || readFields() };
  }
  function applyFields(f) {
    let n = 0;
    if (f.secP && !f.purSec && window.WCFG) { const s = WCFG.fromOld(f.secP); if (s) f = Object.assign({ purSteel: 'S355' }, f, { purSec: s }); } // projects up to v1.4.5
    fieldEls().forEach(e => {
      if (!(e.id in f)) return;
      const v = f[e.id];
      if (e.type === 'checkbox') { if (e.checked === !!v) return; e.checked = !!v; }
      else { if (e.value === String(v)) return; e.value = v; }
      e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); n++;
    });
    if (n && T.update) T.update();
  }

  // ---------- unsaved changes ----------
  let tracking = false, dirty = !!(meta && meta.dirty);
  function setDirty(v) { if (dirty === v) return; dirty = v; if (meta) { meta.dirty = v; keepMeta(); } show(); }
  const set0 = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    const was = tracking && this === window.localStorage && DATA.includes(k) ? this.getItem(k) : v;
    set0.call(this, k, v);
    if (tracking && was !== v) setDirty(true);
  };
  const userEdit = ev => { if (tracking && ev.isTrusted && ev.target.closest && ev.target.closest('.page') && ev.target.id && !SKIP.has(ev.target.id)) setDirty(true); };
  document.addEventListener('input', userEdit, true);
  document.addEventListener('change', userEdit, true);

  // Up to v1.4.5 a refresh (or Safari unloading the tab) put these inputs back to their start values, even with a saved project open.
  const keepWork = () => { if (tracking) ls.set(WORK, JSON.stringify(Object.fromEntries(WORKF.map(id => [id, $(id).value])))); };
  document.addEventListener('input', keepWork);
  document.addEventListener('change', keepWork);

  // ---------- the project button in the header ----------
  const pbtn = el('button', { type: 'button', class: 'projbtn', 'aria-label': 'Project menu' });
  const head = document.querySelector('header.apphead');
  if (head) head.prepend(pbtn);
  function show() {
    pbtn.textContent = '';
    pbtn.append(el('span', { class: 'pi', 'aria-hidden': 'true', text: '📁' }), el('span', { class: 'pn', text: 'Project manager' }));
    if (meta && dirty) pbtn.append(el('span', { class: 'pd', title: 'Not saved', text: '●' }));
    pbtn.classList.toggle('none', !meta);
    document.title = (meta ? meta.name + (dirty ? ' •' : '') + ' – ' : '') + 'Wind_Action_Steel_Build_I';
    box();
  }
  // The project box on the Start page: name, file and where it is kept.
  function box() {
    const b = $('projBox'); if (!b) return;
    b.textContent = '';
    const f = (k, v, cls) => el('div', { class: 'pf' }, el('span', { class: 'pk', text: k }), el('span', { class: 'pv' + (cls ? ' ' + cls : ''), text: v }));
    if (!meta) {
      b.append(el('div', { class: 'pt', text: 'Project: none open' }), f('Your work', 'kept on this device only. Use the Project manager button above.'));
      return;
    }
    const lf = el('div', { class: 'pf pl' }, el('span', { class: 'pk', text: 'Location' }));
    if (meta.kind === 'none') {
      lf.append(el('span', { class: 'pv', text: LIBNAME() + ' › ' + meta.file }));
      if (meta.from) lf.append(el('span', { class: 'pk', text: 'Opened from Files: ' + meta.from }));
      lf.append(el('span', { class: 'pk', text: meta.copied ? 'Last copy to Files: ' + new Date(meta.copied).toLocaleString() : 'No copy in Files yet (Project manager › Copy to Files)' }));
    } else lf.append(el('span', { class: 'pv', text: (meta.kind === 'dir' ? 'Computer folder: ' : '') + (meta.label || 'chosen folder') + ' › ' + meta.file }));
    b.append(el('div', { class: 'pt', text: 'Project: ' + meta.name }), f('File', meta.file), lf,
      f('Status', dirty ? 'changes not saved' : (meta.saved ? 'saved ' + new Date(meta.saved).toLocaleString() : 'saved'), dirty ? 'warn' : ''));
  }
  pbtn.onclick = menu;

  function menu() {
    const where = meta ? (meta.kind === 'none' ? `Location: ${LIBNAME()}. Save keeps it there at once. Copy to Files puts a copy in the Files app.` : `Location: ${meta.label || 'chosen folder'}. Save writes into this folder.`) : 'Work is kept on this device only until you make a project.';
    const body = [el('p', { class: 'projinfo', text: meta ? `Project: ${meta.name}${dirty ? ' (changes not saved)' : ''}` : 'No project is open.' }), el('p', { class: 'projinfo', text: where })];
    const acts = [['New project', () => { guard(newProject); }], ['Open project', () => { guard(openProject); }]];
    if (meta) acts.push(['Save', () => { save(false); }, 'orange'], ['Save as…', () => { save(true); }, 'muted'], ['Close project', () => { guard(closeProject); }, 'dark']);
    if (meta && meta.kind === 'none') acts.push(['Copy to Files…', () => { copyToFiles(); }, 'green']);
    else acts.push(['Save as project…', () => { save(true); }, 'orange']);
    acts.push(['|'], ['Cancel', null, 'muted']);
    S.window('Project', body, acts);
  }
  // Ask before throwing away unsaved work.
  function guard(next) {
    if (!(meta && dirty)) return next();
    S.window('Save changes?', [el('p', { text: `"${meta.name}" has changes that are not saved.` })], [
      ['Save', async () => { if (await save(false)) next(); }, 'orange'],
      ["Don't save", () => { next(); }, 'muted'], ['|'], ['Cancel', null, 'dark']]);
  }

  // ---------- New ----------
  function newProject() { askName('New project', '', async (name, close, path) => {
    const f = await chooseFolder();
    if (!f) return true; // folder picker cancelled: stay in the window
    if (path && f.kind !== 'none') f.label = path;
    let copied;
    const file = safe(name) + EXT, text = JSON.stringify(Object.assign(snapshotFor(name, defaultFields()), { location: f.label }), null, 1);
    if (f.kind === 'dir') {
      try { if (!(await f.dir.getFileHandle(file).then(() => true, () => false)) || await yes(`${file} is already in this folder. Replace it?`)) await dirWrite(f.dir, file, text); else return true; await putDir(f.dir); }
      catch (e) { await say('Not saved', 'The app could not write in this folder. Choose another folder.\n\n' + e.message, 'err'); return true; }
    } else if (f.kind === 'android') {
      if (!AndroidApp.writeInFolder(f.uri, file, text)) { await say('Not saved', 'The app could not write in this folder. Choose another folder.', 'err'); return true; }
    } else {
      try { await handOver(file, text); copied = new Date().toISOString(); } catch (e) { copied = undefined; /* no copy in Files: the app storage still has it */ }
      try { await libPut(file, text); } catch (e) { await say('Not saved', 'The app could not keep the project on this device.\n\n' + e.message, 'err'); return true; }
    }
    close();
    start({ name, file, kind: f.kind, uri: f.uri, label: f.label, copied: f.kind === 'none' ? copied : undefined, saved: new Date().toISOString() }, {}, null, false);
  }); }
  function snapshotFor(name, fields) { const s = snapshot(fields); s.name = name; return s; }
  const yes = q => new Promise(r => S.window('Please confirm', [el('p', { text: q })], [['No', () => r(false), 'muted'], ['|'], ['Yes', () => r(true), 'orange']]));
  function askName(title, value, done) {
    const inp = el('input', { type: 'text', value, placeholder: 'e.g. Warehouse Latakia', autocomplete: 'off', 'aria-label': 'Project name' });
    const note = canFolder() ? 'Next you choose the folder where the project is stored. The app shows it under Location.' : 'The project is kept in the app on this device, so Save works at once with no questions. A copy can go to the Files app too: when the share sheet opens, tap Save to Files. Later, Project manager › Copy to Files makes a new copy.';
    S.window(title, [el('label', { class: 'projlab', text: 'Project name' }, inp), el('p', { class: 'projinfo', text: note })], [
      ['Cancel', null, 'muted'], ['|'],
      [canFolder() ? 'Choose folder…' : 'OK', async close => {
        const n = inp.value.trim();
        if (!n) { inp.focus(); inp.placeholder = 'Type a name first'; return true; }
        return done(n, close);
      }, 'orange']]);
    setTimeout(() => inp.focus(), 50);
  }

  // A fresh load, not a reload: Safari puts back the old form values on a reload, which left fields blank on iPad.
  function fresh() { const u = new URL(location.href); u.searchParams.set('p', Date.now().toString(36)); location.replace(u.toString()); }
  // Switch the app to a project: write its data, then reload so every page starts from it.
  function start(m, storage, fields, unsaved) {
    tracking = false;
    DATA.forEach(k => ls.del(k)); ls.del(WORK);
    Object.entries(storage || {}).forEach(([k, v]) => { if (DATA.includes(k) && typeof v === 'string') ls.set(k, v); });
    try { fields ? sessionStorage.setItem(PEND, JSON.stringify(fields)) : sessionStorage.removeItem(PEND); } catch (e) { /* ignore */ }
    meta = Object.assign(m, { dirty: !!unsaved }); keepMeta();
    fresh();
  }

  // ---------- Open ----------
  function openProject() {
    const folder = canFolder();
    if (!folder) return doOpen();
    S.window('Open project', [
      el('p', { class: 'projinfo', text: 'A project is one file whose name ends with:' }), el('div', { class: 'projext', text: EXT }),
      el('p', { class: 'projinfo', text: folder ? 'Choose the folder that holds it. The app finds the project files in that folder.' : 'Find this file and tap it. On iPhone and iPad look in the Files app, in the folder where you saved it (Browse, then the folder).' })
    ], [['Cancel', null, 'muted'], ['|'], [folder ? 'Choose folder…' : 'Choose file…', () => { doOpen(); }, 'orange']]);
  }
  async function doOpen() {
    if (canFolder()) {
      const f = await chooseFolder();
      if (!f) return;
      let names = [];
      try {
        if (f.kind === 'dir') { for await (const [n, h] of f.dir.entries()) if (h.kind === 'file' && n.endsWith(EXT)) names.push(n); }
        else names = JSON.parse(AndroidApp.listFolder ? AndroidApp.listFolder(f.uri) : '[]').filter(n => n.endsWith(EXT));
      } catch (e) { names = []; }
      names.sort();
      if (!names.length) return say('No project here', `There is no project file (${EXT}) in "${f.label}". Choose the folder you picked when you made the project.`, 'warn');
      const go = async n => {
        let text = null;
        try { text = f.kind === 'dir' ? await (await (await f.dir.getFileHandle(n)).getFile()).text() : AndroidApp.readInFolder(f.uri, n); } catch (e) { text = null; }
        const p = parse(text);
        if (!p) return say('Cannot open', `${n} is not a project file of this app.`, 'err');
        if (f.kind === 'dir') await putDir(f.dir);
        start({ name: p.name || n.replace(EXT, ''), saved: p.saved, file: n, kind: f.kind, uri: f.uri, label: p.location && p.location.endsWith(f.label) ? p.location : f.label }, p.storage, p.fields, false);
      };
      if (names.length === 1) return go(names[0]);
      let d = null;
      d = S.window('Choose the project', [el('p', { class: 'projinfo', text: `Folder: ${f.label}` }), el('div', { class: 'projlist' }, ...names.map(n => S.button(n.replace(EXT, ''), () => { d.close(); go(n); })))], [['Cancel', null, 'muted']]);
      return;
    }
    // No folder access: the projects kept in the app on this device, or a file from Files.
    const names = (await libList()).filter(n => String(n).endsWith(EXT)).sort();
    let d = null;
    const pickFile = () => { d.close(); fromFiles(); };
    d = S.window('Open project', [
      el('p', { class: 'projinfo', text: names.length ? 'Projects kept in the app on ' + LIBNAME().split(' › ')[0].toLowerCase() + ':' : 'No project is kept in the app on this device yet.' }),
      el('div', { class: 'projlist' }, ...names.map(n => S.button(n.replace(EXT, ''), async () => {
        d.close(); const p = parse(await libGet(n).catch(() => null));
        if (!p) return say('Cannot open', `${n} could not be read.`, 'err');
        start({ name: p.name || n.replace(EXT, ''), saved: p.saved, file: n, kind: 'none', label: '', copied: p.copied }, p.storage, p.fields, false);
      })))
    ], [['Cancel', null, 'muted'], ['|'], ['From Files (' + EXT + ')…', () => { pickFile(); return true; }, 'orange']]);
  }
  function fromFiles() {
    const inp = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    inp.onchange = async () => {
      const file = inp.files && inp.files[0]; inp.remove();
      if (!file) return;
      const p = parse(await file.text().catch(() => null));
      if (!p) return say('Cannot open', `${file.name} is not a project file of this app.`, 'err');
      start({ name: p.name || file.name.replace(EXT, '').replace(/\.json$/, ''), saved: p.saved, file: file.name, kind: 'none', label: '', from: file.name }, p.storage, p.fields, false);
      try { await libPut(file.name, JSON.stringify(p, null, 1)); } catch (e) { /* ignore */ }
    };
    document.body.append(inp); inp.click();
  }
  function parse(text) {
    try { const p = JSON.parse(text); return p && p.format === FORMAT && typeof p.storage === 'object' ? p : null; } catch (e) { return null; }
  }

  // ---------- Save / Save as ----------
  async function save(as) {
    if (!meta || as) return saveAs();
    const text = JSON.stringify(snapshot(), null, 1);
    let ok = false;
    try {
      if (meta.kind === 'dir') { const h = await getDir(); if (await allowed(h)) { await dirWrite(h, meta.file, text); ok = true; } }
      else if (meta.kind === 'android' && android()) ok = AndroidApp.canWrite && !AndroidApp.canWrite(meta.uri) ? false : AndroidApp.writeInFolder(meta.uri, meta.file, text);
      else { await libPut(meta.file, text); ok = true; }
    } catch (e) { if (e && e.name === 'AbortError') return false; ok = false; }
    if (!ok) { await say('Not saved', 'The project folder could not be written. Use Save as… to choose the folder again.', 'err'); return false; }
    meta.saved = new Date().toISOString(); keepMeta(); setDirty(false); flash(`Saved ${meta.file}`);
    return true;
  }
  function saveAs() { return new Promise(res => askName(meta ? 'Save project as' : 'Save as project', meta ? meta.name : '', async (name, close, path) => {
    const f = await chooseFolder();
    if (!f) return true;
    if (path && f.kind !== 'none' && (!meta || path !== meta.label)) f.label = path;
    const file = safe(name) + EXT, prev = meta;
    meta = { name, file, kind: f.kind, uri: f.uri, label: f.label, dirty }; // the new name goes into the file
    const text = JSON.stringify(snapshot(), null, 1);
    try {
      if (f.kind === 'dir') { await dirWrite(f.dir, file, text); await putDir(f.dir); }
      else if (f.kind === 'android') { if (!AndroidApp.writeInFolder(f.uri, file, text)) throw new Error('write'); }
      else { await libPut(file, text); meta.files = path || meta.files; }
    } catch (e) { meta = prev; await say('Not saved', 'The app could not write in this folder. Choose another folder.', 'err'); return true; }
    meta.saved = new Date().toISOString(); keepMeta(); setDirty(false); close(); flash(`Saved ${file}`); res(true);
  })); }
  // No folder access: give the file to the phone (share sheet → Save to Files) or download it.
  async function handOver(name, text) {
    if (window.AndroidApp && AndroidApp.saveText) { AndroidApp.saveText(name, text); return; }
    const file = new File([text], name, { type: 'application/json' });
    if (WTProject.ios && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    const a = el('a', { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  // A copy of the project file in the Files app (iPhone/iPad) or Downloads; the share sheet needs the tap, so this is its own button.
  async function copyToFiles() {
    if (dirty) await save(false);
    try { await handOver(meta.file, JSON.stringify(snapshot(), null, 1)); meta.copied = new Date().toISOString(); keepMeta(); box(); flash('Copy handed to Files'); } catch (e) { /* closed */ }
  }

  // ---------- Close ----------
  function closeProject() {
    tracking = false;
    DATA.forEach(k => ls.del(k)); ls.del(WORK); meta = null; keepMeta();
    try { sessionStorage.removeItem(PEND); } catch (e) { /* ignore */ }
    fresh();
  }

  // ---------- exports go into the project folder when there is one ----------
  async function saveExport(name, text) {
    if (!meta) return false;
    try {
      if (meta.kind === 'dir') { const h = await getDir(); if (await allowed(h)) { await dirWrite(h, name, text); return true; } }
      if (meta.kind === 'android' && android()) return !!AndroidApp.writeInFolder(meta.uri, name, text);
    } catch (e) { /* fall back to the normal save */ }
    return false;
  }

  let ft = null;
  function flash(t) {
    let d = $('projflash'); if (!d) { d = el('div', { id: 'projflash', role: 'status' }); document.body.append(d); }
    d.textContent = t; d.hidden = false; clearTimeout(ft); ft = setTimeout(() => { d.hidden = true; }, 2500);
  }
  // Leaving the page with unsaved work: the browser asks (the app cannot word this question).
  window.addEventListener('beforeunload', ev => { if (meta && dirty && tracking) { ev.preventDefault(); ev.returnValue = ''; } });

  window.WTProject = {
    get name() { return meta ? meta.name : null; }, get dirty() { return dirty; }, get folder() { return meta && meta.kind !== 'none' ? meta.label : null; },
    ios: /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), // iPad Safari says Macintosh
    menu, save, saveExport, snapshot, newProject: () => guard(newProject), openProject: () => guard(openProject), closeProject: () => guard(closeProject),
    _androidFolder(uri) { const r = folderWait; folderWait = null; if (r) r(uri || null); }
  };

  // ---------- after loading: put back the fields the pages do not keep themselves, then start watching for changes ----------
  show();
  try { const u = new URL(location.href); if (u.searchParams.has('p')) { u.searchParams.delete('p'); history.replaceState(null, '', u.toString()); } } catch (e) { /* ignore */ }
  const resync = () => document.querySelectorAll('.page [data-src]').forEach(m => { const src = $(m.dataset.src); if (src && m.value !== src.value) m.value = src.value; });
  resync(); window.addEventListener('pageshow', resync);
  let pend = null; try { pend = JSON.parse(sessionStorage.getItem(PEND) || 'null'); sessionStorage.removeItem(PEND); } catch (e) { pend = null; }
  if (!pend) try { applyFields(JSON.parse(ls.get(WORK) || '{}')); } catch (e) { /* ignore */ }
  setTimeout(() => {
    if (pend) applyFields(pend);
    resync();
    setTimeout(() => { tracking = true; keepWork(); if (meta && meta.dirty && !dirty) setDirty(true); }, 600);
  }, 700);
})();
