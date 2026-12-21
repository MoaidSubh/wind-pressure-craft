/*
 * ai-shell.js — the "shell" of PEB - Wind tunnel: Activate menu (5 AI connections), key windows,
 * AI circle, Free registration, Info, About, Exit. Plain JavaScript, no framework, no build step.
 * Works on iPad Safari (touch, no alert(), 16 px inputs, safe areas).
 *
 * The engineering part of the app never touches keys or providers. It only calls:
 *     const text = await AIShell.ask(prompt, { system, maxTokens });
 * and AIShell sends it to the connection the user chose (the one shown in the AI circle).
 *
 * Usage (index.html):
 *     <link rel="stylesheet" href="ai-shell.css">
 *     <div id="shell"></div>
 *     <script src="ai-shell.js"></script>
 *     <script> AIShell.init({ mount: "#shell", appName: "PEB - Wind tunnel", version: "1.0", ... }); </script>
 */
(function () {
  "use strict";

  // ------------------------------------------------------------------ providers
  const PROVIDERS = {
    anthropic: {
      name: "Anthropic (Claude)", short: "Claude", menu: "Anthropic API Key…", field: "key",
      link: "https://platform.claude.com/settings/keys",
      about: "Claude models with your own API key. The most capable connection; paid per use by the key owner.",
    },
    openai: {
      name: "OpenAI (GPT)", short: "GPT", menu: "OpenAI API Key…", field: "key",
      link: "https://platform.openai.com/api-keys",
      about: "GPT models with your own API key; paid per use by the key owner. If Test reports that the provider refuses calls from a web page, use another connection.",
    },
    gemini: {
      name: "Google Gemini (free tier)", short: "Gemini\nfree", menu: "Gemini – free tier…", field: "key", free: true,
      link: "https://aistudio.google.com/app/apikey",
      about: "Gemini models with a free key from Google AI Studio. Limited requests per minute and per day; on the free tier Google may use the requests to improve its products.",
    },
    ollama: {
      name: "Local model – Ollama (free)", short: "Ollama\nfree", menu: "Local model – Ollama (free)…", field: "address", free: true,
      link: "https://ollama.com/download", defaultAddress: "https://",
      about: "A model running on your own computer. On iPad the app is an https page, so Safari only reaches Ollama through an https address (for example a secure tunnel to your PC). Ollama must allow this site: set OLLAMA_ORIGINS to the site address.",
    },
    claude_edu: {
      name: "Claude for Education (university key)", short: "Claude\nEdu", menu: "Claude for Education (university key)…", field: "key", free: true,
      link: "https://claude.com/solutions/education",
      about: "Claude through an API key issued by your university. The student pays nothing. A claude.ai chat licence alone gives no API key – ask your faculty or IT.",
    },
  };
  const ORDER_PAID = ["anthropic", "openai"];
  const ORDER_FREE = ["gemini", "ollama", "claude_edu"];

  const ANTHROPIC_HEADERS = (key) => ({
    "x-api-key": key.trim(),
    "anthropic-version": "2023-06-01",
    "anthropic-dangerous-direct-browser-access": "true",
  });

  // ------------------------------------------------------------------ state & storage
  const CFG = {
    appName: "PEB - Wind tunnel", version: "", subtitle: "", author: "", authorEmail: "",
    infoText: "", aboutText: "", guideText: "", storagePrefix: "pebwt.", remindRegistration: true,
    legacyGeminiKey: null, onExit: null, onChange: null, mount: null, menuExtras: [],
  };
  const K = () => CFG.storagePrefix + "ai";
  const R = () => CFG.storagePrefix + "registration";

  function readStore(store, name) { try { return JSON.parse(store.getItem(name) || "{}"); } catch (e) { return {}; } }
  function writeStore(store, name, value) { try { store.setItem(name, JSON.stringify(value)); return true; } catch (e) { return false; } }
  // Keys remembered on this device live in localStorage; "this session only" keys live in sessionStorage.
  function loadAI() {
    const local = readStore(localStorage, K()), sess = readStore(sessionStorage, K());
    const providers = Object.assign({}, local.providers || {}, sess.providers || {});
    return { providers, use: sess.use || local.use || "" };
  }
  function saveAI(state) {
    const local = { providers: {}, use: state.use }, sess = { providers: {}, use: state.use };
    for (const [p, v] of Object.entries(state.providers)) (v.remember === false ? sess : local).providers[p] = v;
    const ok = writeStore(localStorage, K(), local) && writeStore(sessionStorage, K(), sess);
    if (!ok) message("Not saved", "The browser refused to store data (private browsing or storage full). The connection works only until the page is closed.", "warn");
    notify();
  }

  // ------------------------------------------------------------------ small DOM helpers
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return e;
  }
  const btn = (label, onclick, colour) => el("button", { class: "shell-btn " + (colour || ""), type: "button", onclick }, label);

  function dialog(title, bodyNodes, actions, extraClass) {
    const ov = el("div", { class: "shell-overlay" });
    const box = el("div", { class: "shell-dialog " + (extraClass || ""), role: "dialog", "aria-modal": "true", "aria-label": title });
    const h = el("h2", { text: title });
    const body = el("div", { class: "body" }, bodyNodes);
    const acts = el("div", { class: "actions" });
    box.append(h, body, acts);
    ov.append(box);
    const close = () => ov.remove();
    (actions || [["Close", null, "dark"]]).forEach(([label, fn, colour]) => {
      if (label === "|") { acts.append(el("span", { class: "spacer" })); return; }
      acts.append(btn(label, async () => { const keep = fn ? await fn(close) : false; if (!keep) close(); }, colour));
    });
    ov.addEventListener("click", (ev) => { if (ev.target === ov) close(); });
    document.body.append(ov);
    return { overlay: ov, box, title: h, close };
  }
  // Every message goes into a window: no button may seem to do nothing.
  function message(title, text, kind) {
    return new Promise((res) => {
      const d = dialog(title, el("pre", { text }), [["OK", () => { res(); }, "dark"]], "shell-msg");
      d.title.className = kind || "";
    });
  }
  function confirmBox(title, text, yes, no) {
    return new Promise((res) => {
      dialog(title, el("pre", { text }), [[no || "Cancel", () => res(false), "muted"], ["|"], [yes || "Yes", () => res(true), "orange"]]);
    });
  }
  function textWindow(title, text) { dialog(title, el("pre", { text }), [["Close", null, "dark"]]); }

  // ------------------------------------------------------------------ key checks and tests
  function checkFormat(p, k) {
    k = (k || "").trim();
    if (p === "ollama") {
      if (!/^https?:\/\//i.test(k) || k.length < 10) return "Enter the server address, for example https://my-tunnel.example.com";
      if (k.toLowerCase().startsWith("http://") && location.protocol === "https:")
        return "This app is an https page; Safari blocks http:// addresses from it. Use an https address (a secure tunnel to your PC).";
      return "";
    }
    if (!k) return "The box is empty. Paste your key first.";
    if (/^apikey_/i.test(k)) return "This is the key's ID (name), not the key itself. Copy the secret key.";
    if (p === "gemini") {
      if (k.startsWith("sk-")) return "This is an OpenAI or Anthropic key. A Gemini key comes from Google AI Studio (it normally starts with AIza).";
      return k.length >= 30 ? "" : "The Gemini key looks too short – copy the whole key.";
    }
    if (p === "anthropic" || p === "claude_edu") return k.startsWith("sk-ant-") ? "" : "A Claude key starts with 'sk-ant-'. Please check that the whole key was copied (and that it is not an OpenAI key).";
    if (p === "openai") {
      if (k.startsWith("sk-ant-")) return "This is an Anthropic (Claude) key. Use 'Anthropic API Key…' for it.";
      return k.startsWith("sk-") ? "" : "An OpenAI key normally starts with 'sk-'. Please check that the whole key was copied.";
    }
    return "";
  }

  async function http(url, opts, timeoutMs) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs || 20000);
    try {
      const r = await fetch(url, Object.assign({ signal: ctl.signal }, opts));
      let data = null; try { data = await r.json(); } catch (e) { /* not JSON */ }
      if (!r.ok) {
        const e = new Error(explainStatus(r.status, data)); e.status = r.status; throw e;
      }
      return data;
    } catch (e) {
      if (e.status) throw e;
      if (e.name === "AbortError") throw new Error("The provider did not answer in time. Check the internet connection and try again.");
      throw new Error("No connection to the provider, or the provider refuses calls from a web page (CORS). Check the internet connection, the address, or choose another connection.");
    } finally { clearTimeout(t); }
  }
  function explainStatus(code, data) {
    const detail = data && (data.error && (data.error.message || data.error.type) || data.message) || "";
    const m = {
      400: "The request was refused (400): the key or the model name is wrong.",
      401: "The key was refused (401): it is wrong, expired or deleted.",
      403: "The key has no permission (403) – or the service is not available in your country.",
      404: "Not found (404): the model or the address does not exist.",
      429: "Limit reached (429): too many requests or no credit left. Wait a minute (per-minute limit), until tomorrow (daily limit), or add credit.",
    }[code] || `The provider answered HTTP ${code}.`;
    return detail ? `${m}\n\nProvider says: ${String(detail).slice(0, 300)}` : m;
  }

  // Test = ask the provider which models this key may use. Costs nothing; saves nothing.
  async function listModels(p, k) {
    k = k.trim();
    if (p === "anthropic" || p === "claude_edu") {
      const d = await http("https://api.anthropic.com/v1/models?limit=100", { headers: ANTHROPIC_HEADERS(k) });
      return (d.data || []).map((m) => m.id);
    }
    if (p === "openai") {
      const d = await http("https://api.openai.com/v1/models", { headers: { Authorization: "Bearer " + k } });
      return (d.data || []).map((m) => m.id).filter((i) => /^(gpt|o\d|chatgpt)/i.test(i) && !/(audio|realtime|tts|transcribe|image|search)/i.test(i)).sort();
    }
    if (p === "gemini") {
      const d = await http("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=" + encodeURIComponent(k), {});
      return (d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, "")).filter((i) => /^(gemini|gemma)/.test(i) && !/(embedding|image|tts|audio)/.test(i));
    }
    if (p === "ollama") {
      const d = await http(k.replace(/\/+$/, "") + "/api/tags", {});
      return (d.models || []).map((m) => m.name);
    }
    return [];
  }

  // ------------------------------------------------------------------ the one call the engineering code uses
  // opts.images: [{ mime, data }] (base64, no data: prefix) – sent to providers that read images.
  // opts.webSearch: true – lets Claude (web search tool) and Gemini (Google Search) look things up.
  // After each answer, lastInfo holds { provider, model, sources: [{ title, url }] } (never the key).
  let lastInfo = { provider: "", model: "", sources: [] };
  async function ask(prompt, opts) {
    opts = opts || {};
    const st = loadAI();
    const p = opts.provider || st.use;
    const cfg = st.providers[p];
    if (!p || !cfg || !cfg.key) {
      await message("No AI connection", "No AI connection is active.\n\nOpen the menu Activate and set up one connection (paid or free). Nothing was sent.", "warn");
      throw new Error("No AI connection");
    }
    const model = opts.model || cfg.model;
    const k = cfg.key.trim(), maxTokens = opts.maxTokens || 2048, system = opts.system || "";
    const imgs = opts.images || [], sources = [];
    lastInfo = { provider: p, model, sources };
    if (p === "anthropic" || p === "claude_edu") {
      const content = imgs.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime || "image/jpeg", data: i.data } })).concat([{ type: "text", text: prompt }]);
      const body = { model, max_tokens: maxTokens, messages: [{ role: "user", content }] };
      if (system) body.system = system;
      if (opts.webSearch) body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }];
      const d = await http("https://api.anthropic.com/v1/messages", { method: "POST", headers: Object.assign({ "content-type": "application/json" }, ANTHROPIC_HEADERS(k)), body: JSON.stringify(body) }, 180000);
      (d.content || []).forEach((b) => { if (b.type === "web_search_tool_result" && Array.isArray(b.content)) b.content.forEach((r) => r.url && sources.push({ title: r.title || r.url, url: r.url })); });
      return (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
    }
    if (p === "openai") {
      const user = imgs.length ? [{ type: "text", text: prompt }].concat(imgs.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime || "image/jpeg"};base64,${i.data}` } }))) : prompt;
      const messages = (system ? [{ role: "system", content: system }] : []).concat([{ role: "user", content: user }]);
      const d = await http("https://api.openai.com/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", Authorization: "Bearer " + k }, body: JSON.stringify({ model, messages }) }, 120000);
      return d.choices && d.choices[0] && d.choices[0].message ? d.choices[0].message.content || "" : "";
    }
    if (p === "gemini") {
      const parts = [{ text: prompt }].concat(imgs.map((i) => ({ inline_data: { mime_type: i.mime || "image/jpeg", data: i.data } })));
      const body = { contents: [{ role: "user", parts }], generationConfig: { maxOutputTokens: maxTokens } };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
      if (opts.webSearch) body.tools = [{ google_search: {} }];
      const d = await http(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(k)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, 120000);
      const c = d.candidates && d.candidates[0];
      ((c && c.groundingMetadata && c.groundingMetadata.groundingChunks) || []).forEach((g) => g.web && sources.push({ title: g.web.title || g.web.uri, url: g.web.uri }));
      return c && c.content ? (c.content.parts || []).map((x) => x.text || "").join("") : "";
    }
    if (p === "ollama") {
      const um = { role: "user", content: prompt }; if (imgs.length) um.images = imgs.map((i) => i.data);
      const messages = (system ? [{ role: "system", content: system }] : []).concat([um]);
      const d = await http(k.replace(/\/+$/, "") + "/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model, messages, stream: false }) }, 600000);
      return d.message ? d.message.content || "" : "";
    }
    throw new Error("Unknown connection: " + p);
  }

  // ------------------------------------------------------------------ status texts and the AI circle
  function statusLine(p) {
    const st = loadAI(), v = st.providers[p], P = PROVIDERS[p];
    if (!v || !v.key) return `${P.name}: not set up (Activate › ${P.menu.replace("…", "")})`;
    const where = v.remember === false ? "this session only" : "saved on this device";
    return `${P.name}: ${p === "ollama" ? "address" : "key"} ${where}, model ${v.model || "—"}${st.use === p ? "  ← in use" : ""}`;
  }
  function activeName() {
    const st = loadAI();
    return st.use && st.providers[st.use] && st.providers[st.use].key ? PROVIDERS[st.use].short : "";
  }
  function updateBadge() {
    const b = document.querySelector(".shell-badge");
    if (!b) return;
    const n = activeName();
    b.textContent = n || "No\nAI";
    b.style.whiteSpace = "pre-line";
    b.classList.toggle("none", !n);
    b.setAttribute("aria-label", n ? "AI in use: " + n.replace("\n", " ") : "No AI connection – tap to see");
  }
  function badgeInfo() {
    const lines = ORDER_PAID.concat(ORDER_FREE).map(statusLine).join("\n");
    const n = activeName();
    message("AI connection", `Active: ${n ? n.replace("\n", " ") : "none"}\n\n${lines}\n\nChange it: menu Activate.`, n ? "ok" : "warn");
  }
  function notify() { updateBadge(); if (typeof CFG.onChange === "function") CFG.onChange(publicState()); }
  function publicState() { const st = loadAI(); return { provider: st.use, model: st.use && st.providers[st.use] ? st.providers[st.use].model : "", registered: isRegistered() }; }

  // ------------------------------------------------------------------ key window (same window for all five)
  function keyWindow(p) {
    const P = PROVIDERS[p];
    const st = loadAI(), cur = st.providers[p] || {};
    const isAddr = P.field === "address";
    const status = el("div", { class: "status", text: statusLine(p) });
    const input = el("input", { type: isAddr ? "url" : "password", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: isAddr ? "https://…" : "Paste your key here", value: cur.key || (isAddr ? P.defaultAddress : "") });
    const show = el("input", { type: "checkbox" });
    show.addEventListener("change", () => { input.type = show.checked ? "text" : "password"; });
    const model = el("select", {}, el("option", { value: cur.model || "", text: cur.model || "— press Test / find models —" }));
    const remember = el("input", { type: "checkbox" }); remember.checked = cur.remember !== false;
    const paste = btn("Paste", async () => {
      try { input.value = (await navigator.clipboard.readText()).trim(); }
      catch (e) { message("Paste", "The browser did not allow reading the clipboard. Tap and hold in the box, then choose Paste.", "warn"); }
    }, "light");

    const body = [
      el("p", { text: P.about }),
      P.free ? el("p", { class: "free", text: "FREE – lower performance than a personal Claude or GPT key. The app checks and records every answer in the same way." }) : null,
      el("p", {}, "Get it here: ", el("a", { href: P.link, target: "_blank", rel: "noopener", text: P.link })),
      status,
      el("label", { text: isAddr ? "Server address" : "Key" }),
      el("div", { class: "row" }, input, paste),
      isAddr ? null : el("label", { class: "check" }, show, "Show characters"),
      el("label", { text: "Model" }), model,
      el("label", { class: "check" }, remember, "Remember on this device (untick on a shared iPad: the key is forgotten when the app is closed)"),
    ];

    const checked = () => {
      const w = checkFormat(p, input.value);
      if (w) { message(P.name, w, "warn"); return null; }
      return input.value.trim();
    };
    const refresh = () => { status.textContent = statusLine(p); notify(); };

    const test = async () => {
      const k = checked(); if (!k) return true;
      status.textContent = "Testing…";
      try {
        const ms = await listModels(p, k);
        if (!ms.length) { refresh(); await message("Test", p === "ollama" ? "Ollama answers, but no model is installed yet. On the PC type:  ollama pull qwen2.5:7b" : "The key works, but no model is offered for it.", "warn"); return true; }
        const keep = model.value;
        model.replaceChildren(...ms.map((m) => el("option", { value: m, text: m })));
        if (ms.includes(keep)) model.value = keep;
        refresh();
        message("Test", `${p === "ollama" ? "The connection works." : "The key works."} ${ms.length} model(s) available.\n\nChoose one in 'Model', then press Save.`, "ok");
      } catch (e) { refresh(); message("Test – not working", e.message, "err"); }
      return true; // keep the window open
    };
    const save = async () => {
      const k = checked(); if (!k) return true;
      if (!model.value) { message(P.name, "Choose a model first: press 'Test / find models'.", "warn"); return true; }
      const s = loadAI();
      s.providers[p] = { key: k, model: model.value, remember: remember.checked };
      s.use = p; saveAI(s); refresh();
      message("Saved", `${P.name} is saved ${remember.checked ? "on this device" : "for this session only"} and is now in use.\nModel: ${model.value}`, "ok");
      return true;
    };
    const use = async () => {
      const s = loadAI();
      if (!s.providers[p] || !s.providers[p].key) { message("Use this", "Save first.", "warn"); return true; }
      if (model.value) s.providers[p].model = model.value;
      s.use = p; saveAI(s); refresh();
      message("Use this", `${P.name} is now the connection in use (model ${s.providers[p].model}).`, "ok");
      return true;
    };
    const remove = async () => {
      const s = loadAI();
      if (!s.providers[p]) { message("Remove", "Nothing is saved for this connection.", "warn"); return true; }
      if (!(await confirmBox("Remove", `Remove ${P.name} from this device?`, "Remove", "Keep"))) return true;
      delete s.providers[p]; if (s.use === p) s.use = "";
      saveAI(s); input.value = isAddr ? P.defaultAddress : ""; refresh();
      message("Remove", "Removed.", "ok");
      return true;
    };
    dialog(P.name, body, [
      ["Save", save, "orange"], ["Test / find models", test], ["Use this", use], ["Remove", remove, "muted"],
      ["|"], P.free ? ["Guide", () => { textWindow("Guide – " + P.name, GUIDES[p]); return true; }, "light"] : null, ["Done", null, "dark"],
    ].filter(Boolean));
  }

  // ------------------------------------------------------------------ Activate menu
  function openMenu(anchor) {
    document.querySelectorAll(".shell-menu").forEach((m) => m.remove());
    const m = el("div", { class: "shell-menu", role: "menu" });
    const item = (label, fn) => el("button", { type: "button", role: "menuitem", onclick: () => { m.remove(); fn(); } }, label);
    ORDER_PAID.forEach((p) => m.append(item(PROVIDERS[p].menu, () => keyWindow(p))));
    m.append(el("div", { class: "sep" }), el("div", { class: "label", text: "Free – lower performance (students):" }));
    ORDER_FREE.forEach((p) => m.append(item("   " + PROVIDERS[p].menu, () => keyWindow(p))));
    m.append(el("div", { class: "sep" }), item("Which AI connection? (guide)…", () => textWindow("AI connections – which one?", CONNECTIONS_GUIDE)));
    // App-specific items (init option menuExtras: [{ label, onClick }]) go last, below their own line.
    const extras = Array.isArray(CFG.menuExtras) ? CFG.menuExtras : [];
    if (extras.length) { m.append(el("div", { class: "sep" })); extras.forEach((x) => m.append(item(x.label, x.onClick))); }
    document.body.append(m);
    const r = anchor.getBoundingClientRect();
    m.style.top = Math.min(r.bottom + 6, window.innerHeight - m.offsetHeight - 8) + "px";
    m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - m.offsetWidth - 8)) + "px";
    setTimeout(() => document.addEventListener("click", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("click", off); } }), 0);
  }

  // ------------------------------------------------------------------ Free registration
  const ROLES = ["Student (bachelor)", "Student (master)", "PhD student", "Researcher / scientist", "University lecturer", "Practising engineer", "Other"];
  const FIELDS = [["name", "Your name *"], ["role", "You are *"], ["affiliation", "University / institute / company *"], ["country", "Country *"], ["email", "Your e-mail *"], ["interest", "Your interest (optional)"]];
  const loadReg = () => readStore(localStorage, R());
  const isRegistered = () => !!loadReg().sent;
  function regBody(d) {
    const L = [`Dear ${CFG.author || "author"},`, "", `I use ${CFG.appName}${CFG.version ? " (" + CFG.version + ")" : ""} and I register as a user:`, "",
      `Name:         ${d.name || ""}`, `I am:         ${d.role || ""}`, `Affiliation:  ${d.affiliation || ""}`, `Country:      ${d.country || ""}`, `E-mail:       ${d.email || ""}`];
    if (d.interest) L.push(`Interest:     ${d.interest}`);
    L.push("", d.contact !== false ? "I would like to be informed about updates and joint work." : "Please use my address only to confirm this registration.", "", "Best regards,", d.name || "");
    return L.join("\n");
  }
  function regMissing(d) {
    const out = FIELDS.filter(([k, lab]) => lab.endsWith("*") && !String(d[k] || "").trim()).map(([, lab]) => lab.replace(" *", ""));
    if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) out.push("a valid e-mail address");
    return out;
  }
  function registration(first) {
    const d0 = loadReg(), inputs = {};
    const subject = `${CFG.appName} – registration`;
    const form = FIELDS.map(([k, lab]) => {
      inputs[k] = k === "role"
        ? el("select", {}, el("option", { value: "", text: "— choose —" }), ROLES.map((r) => el("option", { value: r, text: r })))
        : el("input", { type: k === "email" ? "email" : "text", value: d0[k] || "", autocomplete: k === "email" ? "email" : k === "name" ? "name" : "off" });
      if (k === "role") inputs[k].value = d0.role || "";
      return [el("label", { text: lab }), inputs[k]];
    });
    const contact = el("input", { type: "checkbox" }); contact.checked = d0.contact !== false;
    const data = () => { const d = {}; for (const k in inputs) d[k] = inputs[k].value.trim(); d.contact = contact.checked; return d; };
    const ready = () => {
      const d = data(), miss = regMissing(d);
      if (miss.length) { message("Free registration", "Please fill in: " + miss.join(", ") + ".", "warn"); return null; }
      writeStore(localStorage, R(), Object.assign(loadReg(), d)); return d;
    };
    const open = (kind) => {
      const d = ready(); if (!d) return true;
      const b = regBody(d), to = CFG.authorEmail;
      const url = kind === "mail" ? `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(b)}`
        : kind === "gmail" ? "https://mail.google.com/mail/?" + new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body: b })
        : "https://outlook.live.com/mail/0/deeplink/compose?" + new URLSearchParams({ to, subject, body: b });
      if (kind === "mail") location.href = url; else window.open(url, "_blank", "noopener");
      message("Free registration", `The e-mail is prepared (to ${to}). Press SEND there, then come back and press 'I have sent the e-mail'.`, "ok");
      return true;
    };
    const copy = async () => {
      const d = ready(); if (!d) return true;
      try { await navigator.clipboard.writeText(`To: ${CFG.authorEmail}\nSubject: ${subject}\n\n${regBody(d)}`); message("Free registration", "Copied: address, subject and text. Paste them into your e-mail and send.", "ok"); }
      catch (e) { message("Free registration", "The browser did not allow copying. Use one of the e-mail buttons instead.", "warn"); }
      return true;
    };
    const sent = () => {
      const d = ready(); if (!d) return true;
      writeStore(localStorage, R(), Object.assign(loadReg(), d, { sent: true, date: new Date().toISOString().slice(0, 10) }));
      updateReg(); notify();
      message("Free registration", `Thank you, ${d.name}! You are registered.`, "ok");
      return false;
    };
    const later = () => { writeStore(localStorage, R(), Object.assign(loadReg(), data())); return false; };
    const dlg = dialog("Free registration", [
      el("p", { text: `${CFG.appName} is free for research, teaching and learning. The only condition is ONE e-mail to the author (${CFG.authorEmail}) telling who you are. Nothing is sent automatically, and the app works fully before that.` }),
      form, el("label", { class: "check" }, contact, "I would like to be informed about updates and joint work."),
      el("p", { class: "status", text: "Privacy: your answers stay on this device and go only into the e-mail that YOU send." }),
    ], [["E-mail app", () => open("mail"), "orange"], ["Gmail", () => open("gmail")], ["Outlook.com", () => open("outlook")], ["Copy text", copy, "light"],
      ["|"], ["I have sent the e-mail", sent, "green"], [isRegistered() ? "Close" : "Later", later, "dark"]]);
    if (first) dlg.title.textContent = "Free registration – one e-mail, please";
  }
  function updateReg() {
    const l = document.querySelector(".shell-reg"); if (!l) return;
    const ok = isRegistered();
    l.textContent = ok ? "✔ Registered" : "Free registration: one e-mail – tap here";
    l.classList.toggle("ok", ok);
  }

  // ------------------------------------------------------------------ Exit
  async function exitApp() {
    if (!(await confirmBox("Exit", `Leave ${CFG.appName}?\n\nKeys saved "for this session only" are forgotten now.`, "Exit", "Stay"))) return;
    try { sessionStorage.removeItem(K()); } catch (e) { /* ignore */ }
    notify();
    if (typeof CFG.onExit === "function") return CFG.onExit();
    // A web page cannot close the Safari tab or a Home Screen app itself.
    message("Goodbye", "You can now close this tab, or swipe the app away. Your saved settings stay on this device.", "ok");
  }

  // ------------------------------------------------------------------ header
  function buildHeader(root) {
    const badge = el("div", { class: "shell-badge", role: "button", tabindex: "0", onclick: badgeInfo });
    const act = btn("Activate ▾", (ev) => { ev.stopPropagation(); openMenu(ev.currentTarget); });
    root.replaceChildren(el("header", { class: "shell-header" },
      el("div", { class: "shell-title" }, el("b", { text: `${CFG.appName}${CFG.version ? "  ·  " + CFG.version : ""}` }), CFG.subtitle ? el("small", { text: CFG.subtitle }) : null),
      badge,
      el("div", { class: "shell-buttons" },
        act,
        btn("Free registration", () => registration(false), "green"),
        btn("Info", () => textWindow("Info – " + CFG.appName, CFG.infoText || "(info text)")),
        btn("About", () => textWindow("About – " + CFG.appName, (CFG.aboutText || "") + "\n\n" + regStatusLine())),
        btn("Exit", exitApp, "dark")),
      el("span", { class: "shell-reg", role: "button", tabindex: "0", onclick: () => registration(false) })));
    updateBadge(); updateReg();
  }
  function regStatusLine() {
    const d = loadReg();
    return d.sent ? `Registered: ${d.name || "-"}, ${d.affiliation || "-"} (e-mail sent ${d.date || "-"})` : "Not registered yet – free registration: one e-mail to the author.";
  }

  // ------------------------------------------------------------------ guides (no engineering content)
  const CONNECTIONS_GUIDE = `AI CONNECTIONS – WHICH ONE, AND HOW TO ACTIVATE IT

The app asks a language model at some steps. Five connections are possible (menu Activate). All five work in the same places; the app checks every answer in the same way and records which model was used.

THE MOST EFFECTIVE (paid by the key owner)
  Anthropic API Key…   Claude models     ${PROVIDERS.anthropic.link}
  OpenAI API Key…      GPT models        ${PROVIDERS.openai.link}
  One is enough. If OpenAI's Test says the provider refuses calls from a web page, use another connection.

FREE – LOWER PERFORMANCE (students)
  Gemini – free tier                 a free key from Google AI Studio
  Local model – Ollama               a model on your own computer (needs an https address on iPad)
  Claude for Education               an API key issued by your university

EVERY WINDOW WORKS THE SAME WAY
  Paste → Test / find models → choose Model → Save (it is now in use).
  Test costs nothing and saves nothing. "Use this" switches between saved connections.
  "Remember on this device": untick on a shared iPad.
  The circle at the top shows the connection in use; tap it to see all of them.

SAFETY OF YOUR KEY
  The key stays in this browser on this device and goes only to its provider.
  It is not encrypted. Do not save a key on a shared or public device; remove it with "Remove".`;

  const GUIDES = {
    gemini: `GEMINI – FREE TIER

1. Open ${PROVIDERS.gemini.link} and sign in with a Google account.
2. Press "Create API key" and copy it (it normally starts with AIza).
3. In this app: Activate › Gemini – free tier… › Paste › Test / find models › choose a model › Save.

Problems: 429 = free limit reached – wait a minute or until tomorrow. 400 / 403 = wrong key or not available in your country.`,
    ollama: `LOCAL MODEL – OLLAMA (FREE)

A model runs on your own computer. On iPad, Safari reaches it only through an https address.
1. Install Ollama on your PC: ${PROVIDERS.ollama.link}, then download a model, e.g.  ollama pull qwen2.5:7b
2. Allow this site: set the environment variable OLLAMA_ORIGINS to this site's address and restart Ollama.
3. Give Ollama an https address (for example a secure tunnel to port 11434).
4. In this app: Activate › Local model – Ollama… › Server address › Test / find models › choose a model › Save.

Problems: "no connection" = Ollama is not running, the address is http://, or OLLAMA_ORIGINS does not allow this site.`,
    claude_edu: `CLAUDE FOR EDUCATION (UNIVERSITY KEY)

1. Ask your supervisor, faculty or IT office for a Claude API key for the course or research project. A claude.ai chat licence alone gives no API key.
2. You receive a key that starts with sk-ant-. Keep it private.
3. In this app: Activate › Claude for Education… › Paste › Test / find models › choose a model › Save.

The university may set a budget on the key; when it is used up the provider answers with an error – ask the person who gave you the key.`,
  };

  // ------------------------------------------------------------------ public API
  function init(cfg) {
    Object.assign(CFG, cfg || {});
    const root = typeof CFG.mount === "string" ? document.querySelector(CFG.mount) : CFG.mount;
    if (!root) throw new Error("AIShell.init: mount element not found");
    // Take over a Gemini key the app already stored before the shell existed (once).
    if (typeof CFG.legacyGeminiKey === "function") {
      const s = loadAI(); const old = (CFG.legacyGeminiKey() || "").trim();
      if (old && !(s.providers.gemini && s.providers.gemini.key)) { s.providers.gemini = { key: old, model: CFG.legacyGeminiModel || "", remember: true }; if (!s.use) s.use = "gemini"; saveAI(s); }
    }
    buildHeader(root);
    if (CFG.remindRegistration && !isRegistered()) setTimeout(() => registration(true), 900);
  }

  window.AIShell = {
    init, ask, providers: PROVIDERS, lastInfo: () => Object.assign({}, lastInfo),
    activeProvider: () => loadAI().use, activeModel: () => publicState().model, isRegistered,
    openActivate: (anchor) => openMenu(anchor || document.querySelector(".shell-btn")),
    openKeyWindow: keyWindow, openRegistration: () => registration(false), message, textWindow,
    window: dialog, button: btn,
  };
})();
