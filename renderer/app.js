/* BetterTerm window: toolbar, sidebar, tabs, split panes, dialogs and settings. */
'use strict';

const T = window.BTThemes;
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

let lib, platform, isWin, isMac, pwIds, canEncrypt, secureCRT, keywordSetFiles, appVersion;
const sessions = new Map();          // id → session
let tabs = [];                       // { id, root, focused }
let activeTab = null;
let broadcast = 'off';               // off | tab | all
const ui = { sidebar: true, page: 'hosts', search: '', snipSearch: '', selectedHost: null, msg: null, collapsedSnip: new Set(['Wireless – AireOS WLC (legacy)']) };

// ------------------------------------------------------------------ helpers
function summary(h) {
  switch (h.kind) {
    case 'ssh': {
      if (h.sshAlias) return `ssh ${h.sshAlias}`;
      let s = h.username ? `${h.username}@${h.hostname}` : h.hostname;
      if (h.port && Number(h.port) !== 22) s += `:${h.port}`;
      return s;
    }
    case 'telnet': return `telnet ${h.hostname}` + (Number(h.port) !== 23 ? `:${h.port}` : '');
    case 'serial': return `${(h.serialPort || 'Serial (choose port)').replace(/^\/dev\//, '')} @ ${h.baud || 9600}`;
    default: return 'Local shell';
  }
}
const hostName = (h) => (h.kind === 'local' ? 'Local Shell' : h.name || summary(h));
const kindIcon = (k) => ({ ssh: 'server', telnet: 'globe', serial: 'plug', local: 'terminal' }[k] || 'server');
const kindLabel = (k) => ({ ssh: 'SSH', telnet: 'Telnet', serial: 'Serial', local: 'Local' }[k]);
const theme = () => T.byId(lib.settings.themeID);
const isLive = (s) => s && (s.state === 'connecting' || s.state === 'connected');
const keyLabel = (mac, win) => (isMac ? mac : win);

let saveTimer = null;
function save(keys = ['hosts', 'snippets', 'recents', 'settings']) {
  clearTimeout(saveTimer);
  const pending = save.pending = new Set([...(save.pending || []), ...keys]);
  saveTimer = setTimeout(() => {
    const partial = {};
    for (const k of pending) partial[k] = lib[k];
    save.pending = new Set();
    window.bt.invoke('lib:update', partial);
  }, 150);
}

async function confirmBox(message, detail, buttons, type) {
  return window.bt.invoke('dialog:confirm', { message, detail, buttons, type });
}
const popup = (items) => window.bt.invoke('menu:popup', items);

// ------------------------------------------------------------------ theme
function applyTheme() {
  const t = theme();
  const s = lib.settings;
  const root = document.documentElement.style;
  let c;
  if (s.matchWindowToTheme) c = T.chrome(t);
  else {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    c = dark
      ? { bg: '#1E1E1E', fg: '#E4E4E4', chrome: '#252526', chromeDeep: '#1B1B1C', divider: '#3A3A3C', dim: '#9A9A9F', hover: '#323234', accent: t.accent, orange: t.orange }
      : { bg: '#FFFFFF', fg: '#1F2328', chrome: '#F3F3F3', chromeDeep: '#EAEAEA', divider: '#D5D5D5', dim: '#6E7781', hover: '#E3E3E3', accent: t.accent, orange: t.orange };
  }
  root.setProperty('--bg', c.bg); root.setProperty('--fg', c.fg); root.setProperty('--chrome', c.chrome);
  root.setProperty('--chrome-deep', c.chromeDeep); root.setProperty('--divider', c.divider); root.setProperty('--dim', c.dim);
  root.setProperty('--hover', c.hover); root.setProperty('--accent', c.accent); root.setProperty('--orange', c.orange);
  window.bt.send('app:theme', s.matchWindowToTheme ? (t.isDark ? 'dark' : 'light') : 'system');
  for (const ses of sessions.values()) applyTermOptions(ses);
}

function xtermTheme(t) {
  const a = t.ansi;
  return {
    background: t.background, foreground: t.foreground, cursor: t.cursor, cursorAccent: t.background,
    selectionBackground: t.selection,
    black: a[0], red: a[1], green: a[2], yellow: a[3], blue: a[4], magenta: a[5], cyan: a[6], white: a[7],
    brightBlack: a[8], brightRed: a[9], brightGreen: a[10], brightYellow: a[11], brightBlue: a[12], brightMagenta: a[13], brightCyan: a[14], brightWhite: a[15],
  };
}

function fontStack() {
  const f = lib.settings.fontName;
  return `"${f}", "Cascadia Mono", Consolas, Menlo, "Courier New", monospace`;
}

function applyTermOptions(s) {
  const st = lib.settings;
  s.term.options.theme = xtermTheme(theme());
  s.term.options.fontFamily = fontStack();
  s.term.options.fontSize = st.fontSize;
  s.term.options.cursorStyle = st.cursorShape;
  s.term.options.cursorBlink = st.cursorBlink;
  s.term.options.scrollback = st.scrollback;
  s.body && (s.body.style.background = theme().background);
  fitSoon(s);
}

// ------------------------------------------------------------------ sessions
function makeSession(host, { log = false } = {}) {
  const id = uid();
  const st = lib.settings;
  const term = new window.Terminal({
    allowProposedApi: true, fontFamily: fontStack(), fontSize: st.fontSize, cursorStyle: st.cursorShape,
    cursorBlink: st.cursorBlink, scrollback: st.scrollback, theme: xtermTheme(theme()),
    macOptionIsMeta: false, rightClickSelectsWord: false, windowsPty: isWin ? { backend: 'conpty' } : undefined,
  });
  const fit = new window.FitAddon.FitAddon();
  const search = new window.SearchAddon.SearchAddon();
  term.loadAddon(fit);
  term.loadAddon(search);
  term.loadAddon(new window.WebLinksAddon.WebLinksAddon((_e, url) => window.bt.send('shell:external', url)));
  const el = document.createElement('div');
  el.className = 'term-host';
  const s = { id, host: { ...host }, term, fit, search, el, state: 'connecting', logging: false, logFile: null, title: hostName(host), opened: false };
  sessions.set(id, s);

  term.onData((d) => sendInput(s, d));
  term.onTitleChange((t) => { if (s.host.kind === 'local' && t) { s.title = t; renderTabs(); } });
  term.onSelectionChange(() => {
    if (lib.settings.copyOnSelect && term.hasSelection()) window.bt.clipboard.write(term.getSelection());
  });
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    const k = e.key.toLowerCase();
    if (!isMac) {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && k === 'c' && term.hasSelection()) { copySel(s); return false; }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && k === 'v') { pasteInto(s); e.preventDefault(); return false; }
      if (e.shiftKey && k === 'insert') { pasteInto(s); e.preventDefault(); return false; }
      if (e.ctrlKey && k === 'insert') { copySel(s); return false; }
    }
    return true;
  });
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); terminalMenu(s); });
  el.addEventListener('mousedown', () => focusSession(s));
  new ResizeObserver(() => fitSoon(s)).observe(el);

  window.bt.invoke('session:create', { id, host: s.host, cols: 80, rows: 24, logging: log });
  return s;
}

function fitSoon(s) {
  if (s.fitPending) return;
  s.fitPending = true;
  requestAnimationFrame(() => {
    s.fitPending = false;
    if (!s.el.isConnected || !s.el.clientWidth) return;
    if (!s.opened) { s.term.open(s.el); s.opened = true; }
    try { s.fit.fit(); } catch { return; }
    if (s.cols !== s.term.cols || s.rows !== s.term.rows) {
      s.cols = s.term.cols; s.rows = s.term.rows;
      window.bt.send('session:resize', s.id, s.cols, s.rows);
      renderStatus();
    }
  });
}

function broadcastTargets(from) {
  if (broadcast === 'all') return [...sessions.values()];
  if (broadcast === 'tab') {
    const tab = tabs.find((t) => leaves(t.root).includes(from.id));
    return tab ? leaves(tab.root).map((id) => sessions.get(id)).filter(Boolean) : [from];
  }
  return [from];
}
function isBroadcastTarget(s) {
  if (broadcast === 'off') return false;
  if (broadcast === 'all') return true;
  const t = currentTab();
  return !!t && leaves(t.root).includes(s.id);
}

function sendInput(s, data) {
  const targets = broadcastTargets(s);
  for (const t of targets) if (t === s || isLive(t)) window.bt.send('session:input', t.id, data);
}

function sendSnippet(snip) {
  const s = focusedSession();
  if (!s) return;
  const text = snip.text.replace(/\r?\n$/, '').split(/\r?\n/).join('\r') + '\r';
  sendInput(s, text);
  focusSession(s);
}

function copySel(s) {
  if (s.term.hasSelection()) { window.bt.clipboard.write(s.term.getSelection()); s.term.clearSelection(); }
}
function pasteInto(s) {
  const t = window.bt.clipboard.read();
  if (t) s.term.paste(t);
}

async function terminalMenu(s) {
  if (lib.settings.rightClickPaste) {
    if (s.term.hasSelection()) copySel(s); else pasteInto(s);
    return;
  }
  const folders = snippetFolders();
  const snipMenu = folders.map((f) => ({
    label: f || 'General',
    submenu: lib.snippets.filter((x) => x.folder === f).map((x) => ({ id: 'snip:' + x.id, label: x.name })),
  }));
  const id = await popup([
    { id: 'copy', label: 'Copy', enabled: s.term.hasSelection() },
    { id: 'paste', label: 'Paste' },
    { id: 'selectAll', label: 'Select All' },
    { type: 'separator' },
    { label: 'Send Snippet', submenu: snipMenu.length ? snipMenu : [{ label: 'No snippets', enabled: false }] },
    { type: 'separator' },
    { id: 'find', label: 'Find…' },
    { id: 'clear', label: 'Clear Scrollback' },
    { id: 'log', label: s.logging ? 'Stop Logging' : 'Start Logging' },
    { id: 'reconnect', label: 'Reconnect' },
    ...(s.host.kind === 'serial' ? [{ id: 'break', label: 'Send Break' }] : []),
  ]);
  if (!id) return;
  if (id.startsWith('snip:')) { const sn = lib.snippets.find((x) => 'snip:' + x.id === id); if (sn) { focusSession(s); sendSnippet(sn); } return; }
  focusSession(s);
  runAction(id === 'log' ? 'toggleLog' : id);
}

// ------------------------------------------------------------------ tabs & panes
const leaves = (n) => (!n ? [] : n.type === 'leaf' ? [n.id] : [...leaves(n.a), ...leaves(n.b)]);
const currentTab = () => tabs.find((t) => t.id === activeTab) || null;
const focusedSession = () => { const t = currentTab(); return t ? sessions.get(t.focused) : null; };

function openTab(host, opts) {
  const s = makeSession(host, opts);
  const tab = { id: uid(), root: { type: 'leaf', id: s.id }, focused: s.id };
  const i = tabs.findIndex((t) => t.id === activeTab);
  tabs.splice(i >= 0 ? i + 1 : tabs.length, 0, tab);
  activeTab = tab.id;
  renderAll();
  setTimeout(() => focusSession(s), 30);
  return s;
}

function localHost() { return { id: 'local', kind: 'local', name: 'Local Shell' }; }

function connectHost(host, where = 'tab') {
  if (host.kind === 'serial' && !host.serialPort) {
    if (lib.hosts.some((h) => h.id === host.id)) editHost(host); else serialDialog(host);
    return;
  }
  addRecent(host);
  if (where === 'tab' || !currentTab()) openTab(host);
  else split(where === 'right' ? 'row' : 'col', host);
}

function split(dir, host) {
  const tab = currentTab();
  if (!tab) { openTab(host || localHost()); return; }
  const cur = focusedSession();
  const s = makeSession(host || (cur ? cur.host : localHost()));
  const replace = (n) => {
    if (n.type === 'leaf') return n.id === tab.focused ? { type: 'split', dir, ratio: 0.5, a: n, b: { type: 'leaf', id: s.id } } : n;
    return { ...n, a: replace(n.a), b: replace(n.b) };
  };
  tab.root = replace(tab.root);
  tab.focused = s.id;
  renderAll();
  setTimeout(() => focusSession(s), 30);
}

function removeLeaf(n, id) {
  if (n.type === 'leaf') return n.id === id ? null : n;
  const a = removeLeaf(n.a, id), b = removeLeaf(n.b, id);
  if (!a) return b; if (!b) return a;
  return { ...n, a, b };
}

function destroySession(id) {
  const s = sessions.get(id);
  if (!s) return;
  window.bt.send('session:close', id);
  s.term.dispose();
  s.el.remove();
  sessions.delete(id);
}

async function closePane(id, ask = true) {
  const tab = tabs.find((t) => leaves(t.root).includes(id));
  if (!tab) return;
  const s = sessions.get(id);
  if (ask && lib.settings.confirmClose && s && s.host.kind !== 'local' && isLive(s)) {
    const r = await confirmBox(`Disconnect from ${hostName(s.host)}?`, 'The session is still connected.', ['Disconnect', 'Cancel']);
    if (r !== 0) return;
  }
  destroySession(id);
  tab.root = removeLeaf(tab.root, id);
  if (!tab.root) { closeTabNow(tab); return; }
  if (tab.focused === id) tab.focused = leaves(tab.root)[0];
  renderAll();
  const f = focusedSession(); if (f) setTimeout(() => focusSession(f), 30);
}

async function closeTab(tab, ask = true) {
  const live = leaves(tab.root).map((id) => sessions.get(id)).filter((s) => s && s.host.kind !== 'local' && isLive(s));
  if (ask && lib.settings.confirmClose && live.length) {
    const msg = live.length === 1 ? `Disconnect from ${hostName(live[0].host)}?` : `Disconnect ${live.length} sessions?`;
    if ((await confirmBox(msg, 'The session is still connected.', ['Disconnect', 'Cancel'])) !== 0) return;
  }
  closeTabNow(tab);
}
function closeTabNow(tab) {
  leaves(tab.root).forEach(destroySession);
  const i = tabs.indexOf(tab);
  tabs.splice(i, 1);
  if (activeTab === tab.id) activeTab = tabs[Math.min(i, tabs.length - 1)]?.id ?? null;
  renderAll();
  const f = focusedSession(); if (f) setTimeout(() => focusSession(f), 30);
}

function selectTab(id) {
  activeTab = id;
  renderAll();
  const f = focusedSession(); if (f) setTimeout(() => focusSession(f), 30);
}

function focusSession(s) {
  const tab = tabs.find((t) => leaves(t.root).includes(s.id));
  if (!tab) return;
  if (tab.focused !== s.id || activeTab !== tab.id) {
    tab.focused = s.id;
    if (activeTab !== tab.id) { activeTab = tab.id; renderAll(); } else { renderPaneChrome(); renderToolbar(); renderStatus(); }
  }
  if (s.opened) s.term.focus();
}

// ------------------------------------------------------------------ render: panes
function renderPanes() {
  const root = $('#panes');
  root.innerHTML = '';
  const tab = currentTab();
  if (!tab) {
    root.innerHTML = `<div class="empty">${icon('terminal', 40)}<h2>No open sessions</h2>
      <div>Double-click a saved host in the sidebar, type an address in Quick Connect, or:</div>
      <div class="btns"><button class="btn" data-a="newTab">New Local Shell</button><button class="btn" data-a="serial">Serial Console…</button><button class="btn" data-a="newHost">Add Saved Host…</button></div></div>`;
    root.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => runAction(b.dataset.a)));
    return;
  }
  root.appendChild(buildNode(tab.root, tab));
  renderPaneChrome();
  for (const id of leaves(tab.root)) { const s = sessions.get(id); if (s) fitSoon(s); }
}

function buildNode(n, tab) {
  if (n.type === 'leaf') {
    const s = sessions.get(n.id);
    const pane = document.createElement('div');
    pane.className = 'pane';
    pane.dataset.id = n.id;
    pane.innerHTML = `<div class="phead"></div><div class="tbody"></div>`;
    const body = pane.querySelector('.tbody');
    body.style.background = theme().background;
    s.body = body;
    body.appendChild(s.el);
    s.pane = pane;
    return pane;
  }
  const wrap = document.createElement('div');
  wrap.className = 'split ' + (n.dir === 'row' ? 'srow' : 'scol');
  const a = buildNode(n.a, tab), b = buildNode(n.b, tab);
  a.style.flex = `${n.ratio} 1 0`; b.style.flex = `${1 - n.ratio} 1 0`;
  const div = document.createElement('div');
  div.className = 'divider';
  div.onmousedown = (e) => {
    e.preventDefault();
    const rect = wrap.getBoundingClientRect();
    const move = (ev) => {
      const r = n.dir === 'row' ? (ev.clientX - rect.left) / rect.width : (ev.clientY - rect.top) / rect.height;
      n.ratio = Math.min(0.9, Math.max(0.1, r));
      a.style.flex = `${n.ratio} 1 0`; b.style.flex = `${1 - n.ratio} 1 0`;
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  };
  wrap.append(a, div, b);
  return wrap;
}

function renderPaneChrome() {
  const tab = currentTab();
  if (!tab) return;
  const ids = leaves(tab.root);
  const multi = ids.length > 1;
  for (const id of ids) {
    const s = sessions.get(id);
    if (!s || !s.pane) continue;
    const target = isBroadcastTarget(s);
    s.pane.classList.toggle('focused', tab.focused === id);
    s.pane.classList.toggle('bc', target);
    const head = s.pane.querySelector('.phead');
    head.style.display = multi || broadcast !== 'off' ? '' : 'none';
    head.innerHTML = `<span class="dot ${s.state}"></span><span class="t">${esc(s.title)}</span>${target ? '<span class="bcl">Broadcast</span>' : ''}${multi ? `<button title="Close this pane">${icon('x', 12)}</button>` : ''}`;
    const x = head.querySelector('button');
    if (x) x.onclick = (e) => { e.stopPropagation(); closePane(id); };
    head.onmousedown = () => focusSession(s);
    let cd = s.pane.querySelector('.countdown');
    if (s.countdown > 0) {
      if (!cd) { cd = document.createElement('div'); cd.className = 'countdown'; s.pane.querySelector('.tbody').appendChild(cd); }
      cd.textContent = `Reconnecting in ${s.countdown}s… (Esc cancels)`;
    } else if (cd) cd.remove();
  }
}

function toast(s, text) {
  if (!s.pane) return;
  const body = s.pane.querySelector('.tbody');
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = text;
  body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

function openFind(s) {
  if (!s || !s.pane) return;
  let bar = s.pane.querySelector('.findbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'findbar';
    bar.innerHTML = `<input placeholder="Find in scrollback"><button title="Previous">${icon('arrowUp', 14)}</button><button title="Next">${icon('arrowDown', 14)}</button><button title="Close">${icon('x', 14)}</button>`;
    s.pane.querySelector('.tbody').appendChild(bar);
    const [inp, prev, next, close] = bar.querySelectorAll('input,button');
    const opts = { decorations: { matchOverviewRuler: '#888', activeMatchColorOverviewRuler: '#fa0', matchBackground: '#5a4a00', activeMatchBackground: '#a67c00' } };
    const done = () => { s.search.clearDecorations(); bar.remove(); s.term.focus(); };
    inp.oninput = () => s.search.findNext(inp.value, { ...opts, incremental: true });
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') (e.shiftKey ? s.search.findPrevious : s.search.findNext).call(s.search, inp.value, opts);
      if (e.key === 'Escape') done();
    };
    prev.onclick = () => s.search.findPrevious(inp.value, opts);
    next.onclick = () => s.search.findNext(inp.value, opts);
    close.onclick = done;
  }
  bar.querySelector('input').focus();
  bar.querySelector('input').select();
}

// ------------------------------------------------------------------ render: tabs
function renderTabs() {
  const el = $('#tabstrip');
  el.innerHTML = '';
  for (const tab of tabs) {
    const ids = leaves(tab.root);
    const s = sessions.get(tab.focused) || sessions.get(ids[0]);
    if (!s) continue;
    const anyLog = ids.some((id) => sessions.get(id)?.logging);
    const color = T.tabColors[s.host.tabColor] || (tab.id === activeTab ? 'var(--accent)' : null);
    const d = document.createElement('div');
    d.className = 'tab' + (tab.id === activeTab ? ' sel' : '');
    d.title = summary(s.host);
    d.innerHTML = `${color ? `<div class="stripe" style="background:${color}"></div>` : ''}<span class="dot ${s.state}"></span>${icon(kindIcon(s.host.kind), 13)}
      <span class="title">${esc(s.title)}</span>${ids.length > 1 ? `<span class="pc">${ids.length}</span>` : ''}
      ${anyLog ? `<span style="color:#ff5f56" title="Logging">${icon('record', 12)}</span>` : ''}
      <button class="close" title="Close tab">${icon('x', 12)}</button>`;
    d.onmousedown = (e) => { if (e.button === 0 && !e.target.closest('.close')) selectTab(tab.id); };
    d.onauxclick = (e) => { if (e.button === 1) closeTab(tab); };
    d.querySelector('.close').onclick = () => closeTab(tab);
    d.oncontextmenu = async (e) => {
      e.preventDefault();
      const id = await popup([{ id: 'dup', label: 'Duplicate Tab' }, { id: 'rec', label: 'Reconnect' }, { type: 'separator' }, { id: 'close', label: 'Close Tab' }]);
      if (id === 'dup') openTab(s.host);
      if (id === 'rec') window.bt.send('session:reconnect', s.id);
      if (id === 'close') closeTab(tab);
    };
    el.appendChild(d);
  }
  const plus = document.createElement('button');
  plus.className = 'newtab';
  plus.title = `New local shell tab (${keyLabel('⌘T', 'Ctrl+Shift+T')})`;
  plus.innerHTML = icon('plus', 15);
  plus.onclick = () => runAction('newTab');
  el.appendChild(plus);
}

// ------------------------------------------------------------------ render: toolbar
function renderToolbar() {
  const s = focusedSession();
  const el = $('#toolbar');
  if (!el.dataset.built) {
    el.dataset.built = '1';
    el.innerHTML = `
      <button class="tb" data-a="toggleSidebar" id="tb-sidebar" title="Show or hide the sidebar">${icon('sidebar', 17)}<span class="lbl">Sidebar</span></button>
      <button class="tb" id="tb-new" title="New local shell tab (click for serial or a saved host)">${icon('newtab', 17)}<span class="lbl">New Tab<span class="caret">▼</span></span></button>
      <div class="quick">${icon('search', 14)}<input id="quick" placeholder="Quick connect:  user@host:port" spellcheck="false"><button id="quick-go" disabled>Connect</button></div>
      <button class="tb" data-a="splitRight" title="Open a copy of this session to the right">${icon('splitRight', 17)}<span class="lbl">Split Right</span></button>
      <button class="tb" data-a="splitDown" title="Open a copy of this session below">${icon('splitDown', 17)}<span class="lbl">Split Down</span></button>
      <button class="tb" data-a="reconnect" title="Reconnect this session">${icon('reconnect', 17)}<span class="lbl">Reconnect</span></button>
      <button class="tb" id="tb-log" data-a="toggleLog">${icon('doc', 17)}<span class="lbl">Log to File</span></button>
      <button class="tb" id="tb-bc" title="Type into several sessions at once">${icon('broadcast', 17)}<span class="lbl">Broadcast<span class="caret">▼</span></span></button>
      <button class="tb" id="tb-snip" data-a="showSnippetsToggle" title="Saved commands">${icon('snippets', 17)}<span class="lbl">Snippets</span></button>
      <div class="spacer"></div>
      <button class="tb" id="tb-theme" title="Change the color theme">${icon('palette', 17)}<span class="lbl">Theme<span class="caret">▼</span></span></button>
      <button class="tb" data-a="settings" title="Settings">${icon('gear', 17)}<span class="lbl">Settings</span></button>`;
    el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => runAction(b.dataset.a)));
    const q = $('#quick'), go = $('#quick-go');
    q.oninput = () => { go.disabled = !q.value.trim(); };
    const connect = () => { const v = q.value.trim(); if (!v) return; quickConnect(v); q.value = ''; go.disabled = true; };
    q.onkeydown = (e) => { if (e.key === 'Enter') connect(); if (e.key === 'Escape') { q.value = ''; focusedSession()?.term.focus(); } };
    go.onclick = connect;
    $('#tb-new').onclick = async () => {
      const id = await popup([{ id: 'newTab', label: 'Local Shell' }, { id: 'serial', label: 'Serial Console…' }, { id: 'newHost', label: 'New Saved Host…' }]);
      if (id) runAction(id);
    };
    $('#tb-bc').onclick = async () => {
      const id = await popup([
        { id: 'broadcast:off', label: 'Off', checked: broadcast === 'off' },
        { id: 'broadcast:tab', label: 'All panes in this tab', checked: broadcast === 'tab' },
        { id: 'broadcast:all', label: 'All open sessions', checked: broadcast === 'all' },
      ]);
      if (id) runAction(id);
    };
    $('#tb-theme').onclick = async () => {
      const cur = lib.settings.themeID;
      const id = await popup([
        { label: 'Dark', submenu: T.themes.filter((t) => t.isDark).map((t) => ({ id: 'theme:' + t.id, label: t.name, checked: t.id === cur })) },
        { label: 'Light', submenu: T.themes.filter((t) => !t.isDark).map((t) => ({ id: 'theme:' + t.id, label: t.name, checked: t.id === cur })) },
        { type: 'separator' },
        { id: 'fontBigger', label: 'Bigger Text' }, { id: 'fontSmaller', label: 'Smaller Text' },
        { type: 'separator' }, { id: 'settings', label: 'More Appearance Settings…' },
      ]);
      if (!id) return;
      if (id.startsWith('theme:')) { lib.settings.themeID = id.slice(6); settingsChanged(); } else runAction(id);
    };
  }
  $('#tb-sidebar').classList.toggle('active', ui.sidebar);
  $('#tb-snip').classList.toggle('active', ui.sidebar && ui.page === 'snippets');
  const log = $('#tb-log');
  log.disabled = !s;
  log.classList.toggle('rec', !!s?.logging);
  log.innerHTML = s?.logging ? `${icon('record', 17)}<span class="lbl">Logging…</span>` : `${icon('doc', 17)}<span class="lbl">${s ? 'Log to File' : 'Log'}</span>`;
  log.title = s?.logging ? `Logging to ${s.logFile} — click to stop` : 'Save this session to a text file';
  const bc = $('#tb-bc');
  bc.classList.toggle('on', broadcast !== 'off');
  bc.querySelector('.lbl').innerHTML = `${broadcast === 'off' ? 'Broadcast' : 'Broadcast ON'}<span class="caret">▼</span>`;
  $('#tb-theme').style.color = theme().accent;
}

// ------------------------------------------------------------------ render: status bar
function renderStatus() {
  const s = focusedSession();
  const el = $('#statusbar');
  if (!s) { el.innerHTML = `<span>No session</span><span class="spacer"></span><span>${tabs.length} tab${tabs.length === 1 ? '' : 's'}</span>`; return; }
  const stText = {
    connecting: 'Connecting…',
    connected: s.host.kind === 'local' ? 'Running' : 'Connected',
    ended: s.exitCode ? `Disconnected (exit ${s.exitCode})` : 'Disconnected',
    failed: `Failed: ${s.error || ''}`,
  }[s.state];
  const bcText = broadcast === 'tab' ? 'Broadcasting to this tab' : broadcast === 'all' ? 'Broadcasting to all sessions' : '';
  el.innerHTML = `<span class="st"><span class="dot ${s.state}"></span>${esc(stText)}</span>
    <span>${kindLabel(s.host.kind)}${s.host.kind !== 'local' ? ' · ' + esc(summary(s.host)) : ''}</span>
    <span>${s.term.cols}×${s.term.rows}</span>
    ${s.logging ? `<button class="logbtn" title="Show log file">${icon('record', 11)}Logging: ${esc(s.logFile.split(/[\\/]/).pop())}</button>` : ''}
    <span class="spacer"></span>${bcText ? `<span class="bc">${bcText}</span>` : ''}<span>${tabs.length} tab${tabs.length === 1 ? '' : 's'}</span>`;
  const lb = el.querySelector('.logbtn');
  if (lb) lb.onclick = () => window.bt.send('shell:show', s.logFile);
}

// ------------------------------------------------------------------ sidebar
function folderTree(hosts) {
  const root = { name: '', path: '', folders: new Map(), hosts: [] };
  for (const h of hosts) {
    const parts = (h.folder || '').split('/').map((p) => p.trim()).filter(Boolean);
    let n = root;
    for (const p of parts) {
      if (!n.folders.has(p)) n.folders.set(p, { name: p, path: n.path ? n.path + '/' + p : p, folders: new Map(), hosts: [] });
      n = n.folders.get(p);
    }
    n.hosts.push(h);
  }
  return root;
}
const countHosts = (n) => n.hosts.length + [...n.folders.values()].reduce((a, f) => a + countHosts(f), 0);

function folderColorFor(path) {
  const fc = lib.settings.folderColors || {};
  let p = path;
  while (p) {
    if (fc[p]) return fc[p];
    p = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
  }
  return lib.settings.defaultFolderColor;
}
const colorHex = (c) => (!c || c === 'none' ? 'var(--accent)' : T.tabColors[c]);

function renderSidebar() {
  const sb = $('#sidebar');
  sb.classList.toggle('hidden', !ui.sidebar);
  if (!ui.sidebar) return;
  const keepFocus = document.activeElement && sb.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' ? document.activeElement.id : null;
  const scroll = sb.querySelector('.list')?.scrollTop || 0;
  sb.innerHTML = `<div class="seg"><button data-p="hosts" class="${ui.page === 'hosts' ? 'sel' : ''}">Sessions</button><button data-p="snippets" class="${ui.page === 'snippets' ? 'sel' : ''}">Snippets</button></div>`;
  sb.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => { ui.page = b.dataset.p; renderSidebar(); renderToolbar(); }));
  if (ui.page === 'hosts') renderHosts(sb); else renderSnippets(sb);
  const list = sb.querySelector('.list'); if (list) list.scrollTop = scroll;
  if (keepFocus) { const i = document.getElementById(keepFocus); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}

function hostRow(h, { sub, indent = 0, recent = null } = {}) {
  const r = document.createElement('div');
  r.className = 'row' + (ui.selectedHost === h.id ? ' sel' : '');
  r.style.paddingLeft = 6 + indent * 14 + 'px';
  r.tabIndex = 0;
  const tint = T.tabColors[h.tabColor] || { ssh: 'var(--accent)', telnet: 'var(--orange)', serial: '#A873F2', local: 'var(--dim)' }[h.kind];
  r.innerHTML = `<span class="chev"></span><span style="color:${tint}">${icon(kindIcon(h.kind), 15)}</span>
    <span class="name">${esc(hostName(h))}<span class="sub">${esc(sub ?? summary(h))}</span></span>
    ${h.logAuto ? `<span class="badge rec" title="Logs automatically">${icon('record', 11)}</span>` : ''}
    ${pwIds.has(h.id) && h.savePassword ? `<span class="badge" title="Password saved">${icon('key', 12)}</span>` : ''}`;
  r.onclick = () => { ui.selectedHost = h.id; document.querySelectorAll('#sidebar .row.sel').forEach((x) => x.classList.remove('sel')); r.classList.add('sel'); };
  r.ondblclick = () => connectHost(h);
  r.onkeydown = (e) => { if (e.key === 'Enter') connectHost(h); };
  r.oncontextmenu = async (e) => {
    e.preventDefault();
    r.onclick();
    const saved = lib.hosts.some((x) => x.id === h.id);
    const items = [
      { id: 'tab', label: 'Connect in New Tab' }, { id: 'right', label: 'Connect in Split Right' }, { id: 'down', label: 'Connect in Split Down' },
      { type: 'separator' },
      ...(saved ? [{ id: 'edit', label: 'Edit…' }, { id: 'dup', label: 'Duplicate' }, { type: 'separator' }, { id: 'del', label: 'Delete' }]
        : [{ id: 'save', label: 'Save as Host…' }, ...(recent ? [{ id: 'unrecent', label: 'Remove from Recent' }] : [])]),
    ];
    const id = await popup(items);
    if (id === 'tab' || id === 'right' || id === 'down') connectHost(h, id);
    if (id === 'edit') editHost(h);
    if (id === 'dup') { const c = { ...h, id: uid(), name: (h.name || summary(h)) + ' copy', savePassword: false }; lib.hosts.push(c); save(['hosts']); renderSidebar(); }
    if (id === 'del') deleteHost(h, true);
    if (id === 'save') editHost({ ...h, id: uid() }, true);
    if (id === 'unrecent') { lib.recents = lib.recents.filter((x) => x !== recent); save(['recents']); renderSidebar(); }
  };
  return r;
}

function ago(date) {
  const s = Math.round((Date.now() - new Date(date)) / 1000);
  if (s < 60) return 'just now';
  const units = [[60, 'minute'], [3600, 'hour'], [86400, 'day'], [604800, 'week']];
  let pick = units[0];
  for (const u of units) if (s >= u[0]) pick = u;
  const n = Math.floor(s / pick[0]);
  return `${n} ${pick[1]}${n === 1 ? '' : 's'} ago`;
}

function renderHosts(sb) {
  sb.insertAdjacentHTML('beforeend', `<div class="searchbox">${icon('search', 13)}<input id="host-search" placeholder="Search ${lib.hosts.length.toLocaleString()} hosts" value="${esc(ui.search)}" spellcheck="false">${ui.search ? `<button class="clear">${icon('x', 12)}</button>` : ''}</div>`);
  const inp = $('#host-search', sb);
  inp.oninput = () => { ui.search = inp.value; renderSidebar(); };
  inp.onkeydown = (e) => { if (e.key === 'Escape') { ui.search = ''; renderSidebar(); } };
  const clr = sb.querySelector('.searchbox .clear'); if (clr) clr.onclick = () => { ui.search = ''; renderSidebar(); };

  if (secureCRT && !lib.hosts.some((h) => (h.importKey || '').startsWith('securecrt:'))) {
    sb.insertAdjacentHTML('beforeend', `<div class="banner"><b>SecureCRT found on this computer</b>Bring over your saved sessions, folders, usernames and ports in one click. SecureCRT itself isn't changed.<br><button class="btn primary" id="crt-go">Import SecureCRT Sessions</button></div>`);
    $('#crt-go', sb).onclick = () => runAction('importSecureCRT');
  }
  if (ui.msg) {
    sb.insertAdjacentHTML('beforeend', `<div class="msg">${esc(ui.msg)}<button class="x">${icon('x', 12)}</button></div>`);
    sb.querySelector('.msg .x').onclick = () => { ui.msg = null; renderSidebar(); };
  }
  const list = document.createElement('div');
  list.className = 'list';
  sb.appendChild(list);

  const q = ui.search.trim().toLowerCase();
  if (q) {
    const found = lib.hosts.filter((h) => [h.name, h.hostname, h.username, h.folder, h.notes, h.serialPort].join(' ').toLowerCase().includes(q))
      .sort((a, b) => natural(hostName(a), hostName(b)));
    list.insertAdjacentHTML('beforeend', `<div class="section">${found.length} match${found.length === 1 ? '' : 'es'}</div>`);
    for (const h of found.slice(0, 300)) list.appendChild(hostRow(h, { sub: summary(h) + (h.folder ? ' · ' + h.folder : '') }));
  } else {
    const exp = new Set(lib.settings.expandedFolders);
    const toggle = (key) => { if (exp.has(key)) exp.delete(key); else exp.add(key); lib.settings.expandedFolders = [...exp]; save(['settings']); renderSidebar(); };
    if (lib.recents.length) {
      const open = !exp.has('__recent_closed');
      const sec = document.createElement('div');
      sec.className = 'section';
      sec.innerHTML = `${icon(open ? 'chevronDown' : 'chevronRight', 11)}Recent`;
      sec.onclick = () => toggle('__recent_closed');
      list.appendChild(sec);
      if (open) for (const r of lib.recents.slice(0, 6)) {
        const saved = lib.hosts.find((h) => h.id === r.host.id);
        list.appendChild(hostRow(saved || r.host, { sub: ago(r.date), recent: saved ? null : r }));
      }
    }
    const sec = document.createElement('div');
    sec.className = 'section';
    sec.textContent = 'Saved Sessions';
    list.appendChild(sec);
    const tree = folderTree(lib.hosts);
    const walk = (node, depth) => {
      for (const f of [...node.folders.values()].sort((a, b) => natural(a.name, b.name))) {
        const open = exp.has(f.path);
        const r = document.createElement('div');
        r.className = 'row';
        r.style.paddingLeft = 6 + depth * 14 + 'px';
        r.innerHTML = `<span class="chev">${icon(open ? 'chevronDown' : 'chevronRight', 12)}</span><span style="color:${colorHex(folderColorFor(f.path))}">${icon('folder', 16)}</span><span class="name">${esc(f.name)}</span><span class="count">${countHosts(f).toLocaleString()}</span>`;
        r.onclick = () => toggle(f.path);
        r.oncontextmenu = (e) => { e.preventDefault(); folderMenu(f); };
        list.appendChild(r);
        if (open) walk(f, depth + 1);
      }
      for (const h of [...node.hosts].sort((a, b) => natural(hostName(a), hostName(b)))) list.appendChild(hostRow(h, { indent: depth }));
    };
    walk(tree, 0);
  }
  const bottom = document.createElement('div');
  bottom.className = 'sidebar-bottom';
  bottom.innerHTML = `<button class="btn" id="sb-new">${icon('plus', 13)}New Host</button><button class="btn" id="sb-connect">Connect</button><span class="spacer"></span><button class="btn" id="sb-more" title="Import from SecureCRT or ~/.ssh/config, serial console">${icon('more', 14)}More</button>`;
  sb.appendChild(bottom);
  const sel = lib.hosts.find((h) => h.id === ui.selectedHost) || lib.recents.find((r) => r.host.id === ui.selectedHost)?.host;
  $('#sb-connect', sb).disabled = !sel;
  $('#sb-connect', sb).onclick = () => sel && connectHost(sel);
  $('#sb-new', sb).onclick = () => runAction('newHost');
  $('#sb-more', sb).onclick = async () => {
    const id = await popup([
      { id: 'importSecureCRT', label: 'Import from SecureCRT', enabled: secureCRT },
      { id: 'importSSHConfig', label: 'Import from ~/.ssh/config' },
      { type: 'separator' },
      { id: 'serial', label: 'Serial Console…' },
      { id: 'collapse', label: 'Collapse All Folders' },
      { id: 'clearRecent', label: 'Clear Recent' },
    ]);
    if (id === 'collapse') { lib.settings.expandedFolders = []; save(['settings']); renderSidebar(); }
    else if (id === 'clearRecent') { lib.recents = []; save(['recents']); renderSidebar(); }
    else if (id) runAction(id);
  };
}

async function folderMenu(f) {
  const fc = lib.settings.folderColors;
  const parent = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
  const parentHas = parent && folderColorFor(parent) !== lib.settings.defaultFolderColor;
  const cur = fc[f.path] || null;
  const hasSub = Object.keys(fc).some((k) => k.startsWith(f.path + '/'));
  const colors = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];
  const id = await popup([
    { label: 'Folder Color', submenu: [
      { id: 'c:', label: parentHas ? 'Same as Parent Folder' : 'Default', checked: !cur },
      { type: 'separator' },
      ...colors.map((c) => ({ id: 'c:' + c, label: c[0].toUpperCase() + c.slice(1), checked: cur === c })),
    ] },
    ...(hasSub ? [{ id: 'clearSub', label: 'Clear Colors of Subfolders' }] : []),
    { type: 'separator' },
    { id: 'new', label: `New Host in "${f.name}"…` },
  ]);
  if (!id) return;
  if (id.startsWith('c:')) { const c = id.slice(2); if (c) fc[f.path] = c; else delete fc[f.path]; }
  if (id === 'clearSub') for (const k of Object.keys(fc)) if (k.startsWith(f.path + '/')) delete fc[k];
  if (id === 'new') { editHost(await window.bt.invoke('lib:newHost', { folder: f.path }), true); return; }
  save(['settings']); renderSidebar();
}

const snippetFolders = () => [...new Set(lib.snippets.map((s) => s.folder || ''))].sort((a, b) => {
  // Built-in order: Cisco first, then 9800 wireless before legacy AireOS.
  return natural(a, b);
});

function renderSnippets(sb) {
  sb.insertAdjacentHTML('beforeend', `<div class="searchbox">${icon('search', 13)}<input id="snip-search" placeholder="Search snippets" value="${esc(ui.snipSearch)}" spellcheck="false"></div>
    <div class="hint">Click ▶ to send to the active session (or to every broadcast target).</div>`);
  const inp = $('#snip-search', sb);
  inp.oninput = () => { ui.snipSearch = inp.value; renderSidebar(); };
  const list = document.createElement('div');
  list.className = 'list';
  sb.appendChild(list);
  const q = ui.snipSearch.trim().toLowerCase();
  for (const folder of snippetFolders()) {
    const items = lib.snippets.filter((s) => (s.folder || '') === folder && (!q || (s.name + ' ' + s.text).toLowerCase().includes(q)));
    if (!items.length) continue;
    const open = !!q || !ui.collapsedSnip.has(folder);
    const sec = document.createElement('div');
    sec.className = 'section';
    sec.innerHTML = `${icon(open ? 'chevronDown' : 'chevronRight', 11)}${esc(folder || 'General')}<span style="margin-left:auto;font-weight:400">${items.length}</span>`;
    sec.onclick = () => { if (ui.collapsedSnip.has(folder)) ui.collapsedSnip.delete(folder); else ui.collapsedSnip.add(folder); renderSidebar(); };
    list.appendChild(sec);
    if (!open) continue;
    for (const s of items) {
      const r = document.createElement('div');
      r.className = 'row';
      r.innerHTML = `<button class="playbtn" title="Send to session">${icon('play', 17)}</button><span class="name">${esc(s.name)}<span class="mono">${esc(s.text.replace(/\n/g, ' ⏎ '))}</span></span>`;
      r.querySelector('.playbtn').onclick = (e) => { e.stopPropagation(); sendSnippet(s); };
      r.ondblclick = () => sendSnippet(s);
      r.oncontextmenu = async (e) => {
        e.preventDefault();
        const id = await popup([{ id: 'send', label: 'Send' }, { id: 'edit', label: 'Edit…' }, { id: 'dup', label: 'Duplicate' }, { type: 'separator' }, { id: 'del', label: 'Delete' }]);
        if (id === 'send') sendSnippet(s);
        if (id === 'edit') editSnippet(s);
        if (id === 'dup') { lib.snippets.push({ ...s, id: uid(), name: s.name + ' copy' }); save(['snippets']); renderSidebar(); }
        if (id === 'del') { lib.snippets = lib.snippets.filter((x) => x.id !== s.id); save(['snippets']); renderSidebar(); }
      };
      list.appendChild(r);
    }
  }
  const bottom = document.createElement('div');
  bottom.className = 'sidebar-bottom';
  bottom.innerHTML = `<button class="btn" id="sn-new">${icon('plus', 13)}New Snippet</button><span class="spacer"></span><button class="btn" id="sn-builtin" title="Add any built-in snippets you've deleted">Add Built-ins</button>`;
  sb.appendChild(bottom);
  $('#sn-new', sb).onclick = () => editSnippet({ id: uid(), name: '', text: '', folder: '' }, true);
  $('#sn-builtin', sb).onclick = async () => { lib.snippets = await window.bt.invoke('snippets:merge'); renderSidebar(); };
}

// ------------------------------------------------------------------ connect helpers
function parseQuick(input) {
  const words = input.trim().split(/\s+/);
  if (words[0] === 'ssh') words.shift();
  let port = null, user = '', target = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === '-p') { port = parseInt(words[++i], 10) || null; continue; }
    if (w === '-l') { user = words[++i] || ''; continue; }
    if (w.startsWith('-')) continue;
    if (!target) target = w;
  }
  const at = target.lastIndexOf('@');
  if (at >= 0) { user = target.slice(0, at); target = target.slice(at + 1); }
  let host = target;
  const v6 = target.match(/^\[([^\]]+)\](?::(\d+))?$/);
  if (v6) { host = v6[1]; if (v6[2]) port = parseInt(v6[2], 10); }
  else if ((target.match(/:/g) || []).length === 1) { const [h, p] = target.split(':'); host = h; if (p) port = parseInt(p, 10) || port; }
  return { host, port: port || 22, user };
}

async function quickConnect(text) {
  const q = parseQuick(text);
  if (!q.host) return;
  const match = lib.hosts.find((h) => h.kind === 'ssh' && !h.sshAlias && h.hostname.toLowerCase() === q.host.toLowerCase()
    && Number(h.port) === q.port && (!q.user || h.username === q.user));
  const host = match || await window.bt.invoke('lib:newHost', { kind: 'ssh', hostname: q.host, port: q.port, username: q.user });
  connectHost(host);
}

function addRecent(host) {
  if (host.kind === 'local') return;
  lib.recents = lib.recents.filter((r) => r.host.id !== host.id && summary(r.host) !== summary(host));
  lib.recents.unshift({ id: uid(), host, date: new Date().toISOString() });
  lib.recents = lib.recents.slice(0, 15);
  save(['recents']);
  renderSidebar();
}

async function deleteHost(h, ask) {
  if (ask && (await confirmBox(`Delete "${hostName(h)}"?`, 'This removes the saved host and any password saved for it.', ['Delete', 'Cancel'], 'warning')) !== 0) return false;
  lib.hosts = lib.hosts.filter((x) => x.id !== h.id);
  if (pwIds.has(h.id)) pwIds = new Set(await window.bt.invoke('pw:delete', h.id));
  save(['hosts']);
  renderSidebar();
  return true;
}

// ------------------------------------------------------------------ modals
function modal(html, { wide = false } = {}) {
  const root = $('#modal-root');
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}">${html}</div>`;
  root.appendChild(ov);
  const m = ov.firstElementChild;
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); focusedSession()?.term.focus(); };
  const onKey = (e) => {
    if (!root.contains(ov)) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  };
  document.addEventListener('keydown', onKey, true);
  setTimeout(() => { const f = m.querySelector('[autofocus], input, select, textarea'); if (f) f.focus(); }, 10);
  return { m, close };
}

const BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
const TAGS = ['none', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];

async function editHost(orig, isNew = false) {
  const h = { ...orig };
  const existing = !isNew && lib.hosts.some((x) => x.id === h.id);
  const hasPw = pwIds.has(h.id);
  const folders = [...new Set(lib.hosts.map((x) => x.folder).filter(Boolean))].sort(natural);
  const { m, close } = modal(`
    <h3>${existing ? 'Edit ' + esc(hostName(h)) : 'New Saved Host'}</h3>
    <div class="body">
      <div class="fs">General</div>
      <div class="field"><label>Name</label><input type="text" id="h-name" placeholder="e.g. Core Switch 1" value="${esc(h.name)}"></div>
      <div class="field"><label>Folder</label><input type="text" id="h-folder" list="h-folders" placeholder="e.g. Hospital / IDF-2" value="${esc(h.folder)}"><datalist id="h-folders">${folders.map((f) => `<option value="${esc(f)}">`).join('')}</datalist></div>
      <div class="field"><label>Tab color</label><div class="dots" id="h-tags">${TAGS.map((t) => `<button data-t="${t}" title="${t === 'none' ? 'None' : t[0].toUpperCase() + t.slice(1)}" class="${t === 'none' ? 'none' : ''} ${h.tabColor === t ? 'sel' : ''}" style="${t !== 'none' ? 'background:' + T.tabColors[t] : ''}"></button>`).join('')}</div></div>
      <div class="field"><label>Connection type</label><select id="h-kind"><option value="ssh">SSH</option><option value="telnet">Telnet</option><option value="serial">Serial console</option><option value="local">Local shell</option></select></div>
      <div id="h-specific"></div>
      <div class="fs">Options</div>
      <label class="check"><input type="checkbox" id="h-log" ${h.logAuto ? 'checked' : ''}> Log this session to a file automatically</label>
      <label class="check" id="h-arw"><input type="checkbox" id="h-ar" ${h.autoReconnect ? 'checked' : ''}> Reconnect automatically if the connection drops</label>
      <div class="field" style="align-items:start"><label>Notes</label><textarea id="h-notes" rows="3">${esc(h.notes)}</textarea></div>
      <div class="err" id="h-err"></div>
    </div>
    <div class="foot">${existing ? '<button class="btn danger" id="h-del">Delete</button>' : ''}<span class="spacer"></span>
      <button class="btn" id="h-cancel">Cancel</button><button class="btn" id="h-save">Save</button><button class="btn primary" id="h-go">Save &amp; Connect</button></div>`);
  const kind = $('#h-kind', m);
  kind.value = h.kind;
  m.querySelectorAll('#h-tags button').forEach((b) => (b.onclick = () => { h.tabColor = b.dataset.t; m.querySelectorAll('#h-tags button').forEach((x) => x.classList.toggle('sel', x === b)); }));

  const renderSpecific = async () => {
    const box = $('#h-specific', m);
    $('#h-arw', m).style.display = h.kind === 'local' ? 'none' : '';
    if (h.kind === 'ssh' || h.kind === 'telnet') {
      const ssh = h.kind === 'ssh';
      box.innerHTML = `<div class="fs">${ssh ? 'SSH' : 'Telnet'}</div>
        ${ssh && h.sshAlias ? `<div class="field"><label>From ~/.ssh/config</label><div><code>ssh ${esc(h.sshAlias)}</code> <button class="btn" id="h-unalias">Stop using ~/.ssh/config entry</button></div></div>` : `
        <div class="field"><label>Host name or IP</label><input type="text" id="h-host" placeholder="10.1.1.1" value="${esc(h.hostname)}" spellcheck="false"></div>
        <div class="field"><label>Port</label><input type="number" id="h-port" value="${esc(h.port)}" min="1" max="65535" style="width:110px"></div>
        <div class="field"><label>${ssh ? 'Username' : 'Username (for your reference)'}</label><input type="text" id="h-user" placeholder="admin" value="${esc(h.username)}" spellcheck="false"></div>`}
        <label class="check"><input type="checkbox" id="h-savepw" ${h.savePassword ? 'checked' : ''}> Save password (typed automatically at the password prompt)</label>
        <div class="field" id="h-pwrow" style="${h.savePassword ? '' : 'display:none'}"><label>Password</label><input type="password" id="h-pw" placeholder="${hasPw ? 'Leave blank to keep the saved one' : ''}"></div>
        ${canEncrypt ? '' : '<div class="warn">Passwords can\'t be saved securely on this computer.</div>'}
        ${ssh ? `<label class="check"><input type="checkbox" id="h-legacy" ${h.legacy ? 'checked' : ''}> Older device (allow legacy SSH algorithms, e.g. old IOS / WLC)</label>
        <div class="field"><label>Extra ssh options</label><input type="text" id="h-extra" placeholder="-o ProxyJump=jumphost" value="${esc(h.extraArgs)}" spellcheck="false"></div>`
        : '<div class="warn">Telnet is not encrypted. Prefer SSH where the device supports it.</div>'}`;
      const sp = $('#h-savepw', box);
      sp.onchange = () => { $('#h-pwrow', box).style.display = sp.checked ? '' : 'none'; };
      const un = $('#h-unalias', box);
      if (un) un.onclick = () => { readForm(); h.sshAlias = ''; renderSpecific(); };
    } else if (h.kind === 'serial') {
      box.innerHTML = `<div class="fs">Serial</div>
        <div class="field"><label>Port</label><div style="display:flex;gap:6px"><select id="h-sport"><option>Loading…</option></select><button class="btn" id="h-sref">Refresh ports</button></div></div>
        <div class="field"><label>Speed (baud)</label><select id="h-baud">${BAUDS.map((b) => `<option ${Number(h.baud) === b ? 'selected' : ''}>${b}</option>`).join('')}</select></div>`;
      const fill = async () => {
        const ports = await window.bt.invoke('serial:list');
        const sel = $('#h-sport', box);
        const opts = ports.map((p) => `<option value="${esc(p.path)}">${esc(p.label)}</option>`);
        if (h.serialPort && !ports.some((p) => p.path === h.serialPort)) opts.unshift(`<option value="${esc(h.serialPort)}">${esc(h.serialPort)} (not connected)</option>`);
        sel.innerHTML = '<option value="">Choose…</option>' + opts.join('');
        sel.value = h.serialPort || (ports[0]?.path ?? '');
      };
      $('#h-sref', box).onclick = fill;
      fill();
    } else box.innerHTML = '';
  };
  const readForm = () => {
    h.name = $('#h-name', m).value.trim();
    h.folder = $('#h-folder', m).value.split('/').map((s) => s.trim()).filter(Boolean).join('/');
    h.logAuto = $('#h-log', m).checked;
    h.autoReconnect = $('#h-ar', m).checked;
    h.notes = $('#h-notes', m).value;
    const v = (id) => { const e = $(id, m); return e ? e.value : undefined; };
    if (h.kind === 'ssh' || h.kind === 'telnet') {
      if (v('#h-host') !== undefined) { h.hostname = v('#h-host').trim(); h.port = parseInt(v('#h-port'), 10) || (h.kind === 'ssh' ? 22 : 23); h.username = v('#h-user').trim(); }
      h.savePassword = $('#h-savepw', m).checked;
      if (h.kind === 'ssh') { h.legacy = $('#h-legacy', m).checked; h.extraArgs = v('#h-extra').trim(); }
    }
    if (h.kind === 'serial') { h.serialPort = v('#h-sport') || ''; h.baud = parseInt(v('#h-baud'), 10) || 9600; }
  };
  kind.onchange = () => {
    readForm();
    const old = h.kind; h.kind = kind.value;
    if (h.kind === 'telnet' && Number(h.port) === 22) h.port = 23;
    if (h.kind === 'ssh' && Number(h.port) === 23) h.port = 22;
    if (old !== h.kind) renderSpecific();
  };
  await renderSpecific();

  const commit = async () => {
    readForm();
    const err = $('#h-err', m);
    if ((h.kind === 'ssh' && !h.hostname && !h.sshAlias) || (h.kind === 'telnet' && !h.hostname)) { err.textContent = 'Enter a host name or IP address.'; return false; }
    if (h.kind === 'serial' && !h.serialPort) { err.textContent = 'Choose a serial port.'; return false; }
    if (!h.name && h.kind !== 'local') h.name = summary(h);
    const pwEl = $('#h-pw', m);
    try {
      if (h.savePassword && pwEl && pwEl.value) pwIds = new Set(await window.bt.invoke('pw:set', h.id, pwEl.value));
      if (!h.savePassword && pwIds.has(h.id)) pwIds = new Set(await window.bt.invoke('pw:delete', h.id));
    } catch (e) { err.textContent = String(e.message || e); return false; }
    const i = lib.hosts.findIndex((x) => x.id === h.id);
    if (i >= 0) lib.hosts[i] = h; else lib.hosts.push(h);
    if (h.folder) {
      const exp = new Set(lib.settings.expandedFolders);
      let p = ''; for (const part of h.folder.split('/')) { p = p ? p + '/' + part : part; exp.add(p); }
      lib.settings.expandedFolders = [...exp];
    }
    for (const s of sessions.values()) if (s.host.id === h.id) { s.host = { ...h }; window.bt.send('session:setHost', s.id, s.host); }
    save(['hosts', 'settings']);
    ui.selectedHost = h.id;
    renderSidebar();
    return true;
  };
  $('#h-cancel', m).onclick = close;
  $('#h-save', m).onclick = async () => { if (await commit()) close(); };
  $('#h-go', m).onclick = async () => { if (await commit()) { close(); connectHost(h); } };
  m.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('#h-go', m).click(); } });
  const del = $('#h-del', m);
  if (del) del.onclick = async () => { if (await deleteHost(h, true)) close(); };
}

function editSnippet(orig, isNew = false) {
  const s = { ...orig };
  const folders = snippetFolders().filter(Boolean);
  const { m, close } = modal(`
    <h3>${isNew ? 'New Snippet' : 'Edit Snippet'}</h3>
    <div class="body">
      <div class="field"><label>Name</label><input type="text" id="s-name" placeholder="e.g. Show trunk ports" value="${esc(s.name)}"></div>
      <div class="field"><label>Folder</label><input type="text" id="s-folder" list="s-folders" placeholder="e.g. Cisco" value="${esc(s.folder)}"><datalist id="s-folders">${folders.map((f) => `<option value="${esc(f)}">`).join('')}</datalist></div>
      <div class="note">Commands (one per line — each line is sent followed by Enter):</div>
      <textarea id="s-text" rows="8" spellcheck="false" style="font-family:ui-monospace,Consolas,Menlo,monospace">${esc(s.text)}</textarea>
    </div>
    <div class="foot"><span class="spacer"></span><button class="btn" id="s-cancel">Cancel</button><button class="btn primary" id="s-save">Save</button></div>`);
  const text = $('#s-text', m), saveBtn = $('#s-save', m);
  const upd = () => { saveBtn.disabled = !text.value.trim(); };
  text.oninput = upd; upd();
  $('#s-cancel', m).onclick = close;
  saveBtn.onclick = () => {
    s.text = text.value.replace(/\s+$/, '');
    s.name = $('#s-name', m).value.trim() || s.text.slice(0, 30);
    s.folder = $('#s-folder', m).value.trim();
    const i = lib.snippets.findIndex((x) => x.id === s.id);
    if (i >= 0) lib.snippets[i] = s; else lib.snippets.push(s);
    save(['snippets']); renderSidebar(); close();
  };
}

async function serialDialog(preset) {
  const { m, close } = modal(`
    <h3>Serial Console</h3>
    <div class="body">
      <div class="note">Plug in your USB console cable. Cisco consoles normally use 9600 baud, 8-N-1, no flow control.</div>
      <div class="field"><label>Port</label><select id="c-port"></select></div>
      <div class="field"><label>Speed (baud)</label><select id="c-baud">${BAUDS.map((b) => `<option ${b === (preset?.baud || 9600) ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
      <label class="check"><input type="checkbox" id="c-log"> Log to file</label>
      <div class="warn" id="c-none" style="display:none">No serial ports found. Plug in the adapter and click Refresh. Some adapters need a driver (e.g. Prolific or FTDI).</div>
    </div>
    <div class="foot"><button class="btn" id="c-ref">Refresh</button><span class="spacer"></span><button class="btn" id="c-cancel">Cancel</button><button class="btn" id="c-save">Save as Host…</button><button class="btn primary" id="c-go">Connect</button></div>`);
  const fill = async () => {
    const ports = await window.bt.invoke('serial:list');
    const sel = $('#c-port', m);
    sel.innerHTML = ports.map((p) => `<option value="${esc(p.path)}">${esc(p.label)}</option>`).join('');
    const usb = ports.find((p) => /usb|com\d/i.test(p.label));
    if (preset?.serialPort && ports.some((p) => p.path === preset.serialPort)) sel.value = preset.serialPort;
    else if (usb) sel.value = usb.path;
    $('#c-none', m).style.display = ports.length ? 'none' : '';
    $('#c-go', m).disabled = !ports.length; $('#c-save', m).disabled = !ports.length;
  };
  await fill();
  const host = async () => window.bt.invoke('lib:newHost', {
    kind: 'serial', serialPort: $('#c-port', m).value, baud: parseInt($('#c-baud', m).value, 10),
    name: 'Console ' + $('#c-port', m).value.replace(/^\/dev\//, ''), folder: 'Serial',
  });
  $('#c-ref', m).onclick = fill;
  $('#c-cancel', m).onclick = close;
  $('#c-save', m).onclick = async () => { const h = await host(); close(); editHost(h, true); };
  $('#c-go', m).onclick = async () => { const h = await host(); const log = $('#c-log', m).checked; close(); addRecent(h); openTab(h, { log }); };
}

// ------------------------------------------------------------------ settings
const FONTS = ['Cascadia Mono', 'Cascadia Code', 'Consolas', 'Lucida Console', 'JetBrains Mono', 'Fira Code', 'Source Code Pro',
  'IBM Plex Mono', 'Hack', 'SF Mono', 'Menlo', 'Monaco', 'Courier New', 'PT Mono', 'Andale Mono'];
function fontInstalled(f) {
  const c = document.createElement('canvas').getContext('2d');
  const text = 'mmmmmmmmmmlli10OQ';
  c.font = '72px monospace'; const a = c.measureText(text).width;
  c.font = `72px "${f}", monospace`; const b = c.measureText(text).width;
  c.font = '72px serif'; const a2 = c.measureText(text).width;
  c.font = `72px "${f}", serif`; const b2 = c.measureText(text).width;
  return a !== b || a2 !== b2;
}

function settingsChanged() {
  save(['settings']);
  applyTheme();
  renderToolbar(); renderSidebar(); renderTabs(); renderPanes(); renderStatus();
}

function themeCard(t, sel) {
  const c = (n) => T.highlight(t, n);
  return `<div class="tcard ${sel ? 'sel' : ''}" data-id="${t.id}" style="background:${t.background};color:${t.foreground}">
    <div>core-sw1# <span style="opacity:.8">show ip int brief</span></div>
    <div><span style="color:${c('lightblue')}">Gi1/0/1</span>  <span style="color:${c('cyan')}">10.20.30.1</span>  <b style="color:${c('green')}">up</b></div>
    <div><span style="color:${c('lightblue')}">Te1/0/2</span>  unassigned  <b style="color:${c('red')}">down</b></div>
    <div><b style="color:${c('red')}">%LINK-3-UPDOWN</b> <span style="color:${c('pink')}">0011.2233.4455</span></div>
  </div><div class="tname"><span>${esc(t.name)}</span></div>`;
}

function openSettings(tabName = 'appearance') {
  const { m, close } = modal(`<h3>Settings</h3>
    <div class="tabs">${[['appearance', 'Appearance'], ['general', 'General'], ['logging', 'Logging'], ['highlighting', 'Highlighting']].map(([k, l]) => `<button data-t="${k}">${l}</button>`).join('')}</div>
    <div class="body" id="st-body" style="height:520px"></div>
    <div class="foot"><span class="note">Changes are saved as you make them.</span><span class="spacer"></span><button class="btn primary" id="st-done">Done</button></div>`, { wide: true });
  $('#st-done', m).onclick = close;
  const show = (name) => {
    m.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('sel', b.dataset.t === name));
    const body = $('#st-body', m);
    const st = lib.settings;
    if (name === 'appearance') {
      const fonts = FONTS.filter(fontInstalled);
      if (!fonts.includes(st.fontName)) fonts.unshift(st.fontName);
      body.innerHTML = `<div class="fs">Color theme</div>
        <div class="themegrid">${T.themes.map((t) => `<div>${themeCard(t, t.id === st.themeID)}</div>`).join('')}</div>
        <label class="check" style="margin-top:12px"><input type="checkbox" id="st-match" ${st.matchWindowToTheme ? 'checked' : ''}> Match the window (sidebar, tabs, toolbar) to the theme</label>
        <div class="field"><label>Folder color</label><div class="dots" id="st-fcol">${TAGS.map((t) => `<button data-t="${t}" title="${t === 'none' ? 'Theme accent' : t}" class="${t === 'none' ? 'none' : ''} ${st.defaultFolderColor === t ? 'sel' : ''}" style="${t !== 'none' ? 'background:' + T.tabColors[t] : ''}"></button>`).join('')}</div></div>
        <div class="note">Right-click a folder in the sidebar to give it its own color. Subfolders use their parent's color.</div>
        <div class="fs">Text</div>
        <div class="field"><label>Font</label><select id="st-font">${fonts.map((f) => `<option ${f === st.fontName ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></div>
        <div class="field"><label>Size</label><div style="display:flex;gap:10px;align-items:center"><input type="range" id="st-size" min="9" max="28" value="${st.fontSize}" style="flex:1"><span id="st-sizel">${st.fontSize} pt</span></div></div>
        <div class="field"><label>Cursor</label><div style="display:flex;gap:12px;align-items:center"><select id="st-cur" style="width:140px">${[['block', 'Block'], ['bar', 'Bar'], ['underline', 'Underline']].map(([v, l]) => `<option value="${v}" ${st.cursorShape === v ? 'selected' : ''}>${l}</option>`).join('')}</select><label><input type="checkbox" id="st-blink" ${st.cursorBlink ? 'checked' : ''}> Blink</label></div></div>`;
      body.querySelectorAll('.tcard').forEach((c) => (c.onclick = () => { st.themeID = c.dataset.id; settingsChanged(); show('appearance'); }));
      $('#st-match', body).onchange = (e) => { st.matchWindowToTheme = e.target.checked; settingsChanged(); };
      body.querySelectorAll('#st-fcol button').forEach((b) => (b.onclick = () => { st.defaultFolderColor = b.dataset.t; settingsChanged(); show('appearance'); }));
      $('#st-font', body).onchange = (e) => { st.fontName = e.target.value; settingsChanged(); };
      $('#st-size', body).oninput = (e) => { st.fontSize = parseInt(e.target.value, 10); $('#st-sizel', body).textContent = st.fontSize + ' pt'; settingsChanged(); };
      $('#st-cur', body).onchange = (e) => { st.cursorShape = e.target.value; settingsChanged(); };
      $('#st-blink', body).onchange = (e) => { st.cursorBlink = e.target.checked; settingsChanged(); };
    } else if (name === 'general') {
      body.innerHTML = `
        <div class="field"><label>Scrollback</label><div><input type="number" id="st-sb" min="1000" max="200000" step="5000" value="${st.scrollback}" style="width:120px"> lines</div></div>
        <label class="check"><input type="checkbox" id="st-cos" ${st.copyOnSelect ? 'checked' : ''}> Copy text as soon as it is selected (like PuTTY)</label>
        <label class="check"><input type="checkbox" id="st-rcp" ${st.rightClickPaste ? 'checked' : ''}> Right-click pastes, or copies when text is selected (like PuTTY). Off: right-click shows a menu.</label>
        <label class="check"><input type="checkbox" id="st-cc" ${st.confirmClose ? 'checked' : ''}> Ask before closing a connected session</label>
        <div class="fs">Updates</div>
        <div class="note">BetterTerm ${esc(appVersion)}. It checks for new versions by itself and asks before updating.</div>
        <button class="btn" id="st-upd">Check for Updates…</button>`;
      $('#st-sb', body).onchange = (e) => { st.scrollback = Math.min(200000, Math.max(1000, parseInt(e.target.value, 10) || 20000)); settingsChanged(); };
      $('#st-cos', body).onchange = (e) => { st.copyOnSelect = e.target.checked; save(['settings']); };
      $('#st-rcp', body).onchange = (e) => { st.rightClickPaste = e.target.checked; save(['settings']); };
      $('#st-cc', body).onchange = (e) => { st.confirmClose = e.target.checked; save(['settings']); };
      $('#st-upd', body).onclick = () => window.bt.send('app:checkUpdates');
    } else if (name === 'logging') {
      body.innerHTML = `
        <label class="check"><input type="checkbox" id="st-la" ${st.logAll ? 'checked' : ''}> Log every session automatically</label>
        <div class="note">Or turn logging on for one session with the Log to File button, or for one host in its settings.</div>
        <div class="field"><label>Log folder</label><div style="display:flex;gap:6px;align-items:center;min-width:0"><code style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(st.logFolder)}">${esc(st.logFolder)}</code><button class="btn" id="st-lchg">Change…</button><button class="btn" id="st-lopen">Open</button></div></div>
        <div class="note">Logs are plain text with colors and control codes removed — one file per session, named after the host and time. Passwords you type are not echoed by the device, so they don't appear in logs.</div>`;
      $('#st-la', body).onchange = (e) => { st.logAll = e.target.checked; save(['settings']); };
      $('#st-lchg', body).onclick = async () => { const p = await window.bt.invoke('dialog:folder', st.logFolder); if (p) { st.logFolder = p; save(['settings']); show('logging'); } };
      $('#st-lopen', body).onclick = () => window.bt.send('shell:open', st.logFolder);
    } else {
      const rows = st.highlightRules.map((r, i) => `<div class="rule" data-i="${i}">
        <input type="checkbox" class="r-en" ${r.enabled ? 'checked' : ''} title="On / off">
        <span class="sw" style="background:${T.highlight(theme(), r.color) || 'var(--fg)'}"></span>
        <input type="text" class="r-name" value="${esc(r.name)}">
        <input type="text" class="r-pat" value="${esc(r.pattern)}" spellcheck="false" style="font-family:ui-monospace,Consolas,Menlo,monospace">
        <select class="r-col">${T.colorNames.map(([v, l]) => `<option value="${v}" ${r.color === v ? 'selected' : ''}>${l}</option>`).join('')}${T.colorNames.some(([v]) => v === r.color) ? '' : `<option value="${esc(r.color)}" selected>Custom (${esc(r.color)})</option>`}</select>
        <label style="font-size:12px"><input type="checkbox" class="r-bold" ${r.bold ? 'checked' : ''}> Bold</label>
        <span class="ops"><button class="r-up" title="Move up">${icon('arrowUp', 13)}</button><button class="r-del" title="Delete">${icon('x', 13)}</button></span></div>`).join('');
      body.innerHTML = `
        <label class="check"><input type="checkbox" id="st-hl" ${st.highlightEnabled ? 'checked' : ''}> Color keywords in terminal output (IP &amp; MAC addresses, interfaces, errors, up/down…)</label>
        <div class="note">Rules are checked top to bottom; the first match wins. Text the device already colors, and full-screen programs like vi or top, are left alone. Patterns are regular expressions.</div>
        <div class="rules">${rows}</div>
        <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap"><button class="btn" id="st-add">${icon('plus', 13)}Add Rule</button><button class="btn" id="st-reset">Reset to Defaults</button>
        ${keywordSetFiles.length ? `<select id="st-kw" style="width:auto"><option value="">Import SecureCRT Keywords…</option>${keywordSetFiles.map((f) => `<option value="${esc(f)}">${esc(f.split(/[\\/]/).pop())}</option>`).join('')}</select>` : ''}</div>`;
      const commit = () => { save(['settings']); for (const s of sessions.values()) void s; };
      $('#st-hl', body).onchange = (e) => { st.highlightEnabled = e.target.checked; commit(); };
      body.querySelectorAll('.rule').forEach((row) => {
        const r = st.highlightRules[row.dataset.i];
        row.querySelector('.r-en').onchange = (e) => { r.enabled = e.target.checked; commit(); };
        row.querySelector('.r-name').onchange = (e) => { r.name = e.target.value; commit(); };
        row.querySelector('.r-pat').onchange = (e) => {
          try { new RegExp(e.target.value); r.pattern = e.target.value; e.target.style.borderColor = ''; commit(); } catch { e.target.style.borderColor = 'var(--danger)'; }
        };
        row.querySelector('.r-col').onchange = (e) => { r.color = e.target.value; commit(); show('highlighting'); };
        row.querySelector('.r-bold').onchange = (e) => { r.bold = e.target.checked; commit(); };
        row.querySelector('.r-up').onclick = () => { const i = +row.dataset.i; if (i > 0) { const a = st.highlightRules; [a[i - 1], a[i]] = [a[i], a[i - 1]]; commit(); show('highlighting'); } };
        row.querySelector('.r-del').onclick = () => { st.highlightRules.splice(+row.dataset.i, 1); commit(); show('highlighting'); };
      });
      $('#st-add', body).onclick = () => { st.highlightRules.push({ name: 'New keyword', pattern: '\\bkeyword\\b', color: 'orange', bold: true, enabled: true, caseInsensitive: true }); commit(); show('highlighting'); };
      $('#st-reset', body).onclick = () => { st.highlightRules = T.defaultRules(); commit(); show('highlighting'); };
      const kw = $('#st-kw', body);
      if (kw) kw.onchange = async () => {
        if (!kw.value) return;
        const rules = await window.bt.invoke('import:keywords', kw.value);
        st.highlightRules = [...rules, ...T.defaultRules().map((r) => ({ ...r, enabled: false }))];
        commit(); show('highlighting');
      };
    }
  };
  m.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => show(b.dataset.t)));
  show(tabName);
}

function shortcutsDialog() {
  const rows = [
    ['New local shell tab', '⌘T', 'Ctrl+Shift+T'], ['Quick connect', '⌘L', 'Ctrl+Shift+Q'], ['New saved host', '⌘⇧N', 'Ctrl+Shift+N'],
    ['Serial console', '⌘⇧O', 'Ctrl+Shift+O'], ['Split right / down', '⌘D / ⌘⇧D', 'Ctrl+Shift+D / Ctrl+Shift+E'],
    ['Close pane / tab', '⌘W / ⌘⇧W', 'Ctrl+Shift+W / Ctrl+F4'], ['Reconnect', '⌘R', 'Ctrl+Shift+R'],
    ['Start / stop logging', '⌘⇧L', 'Ctrl+Shift+L'], ['Clear scrollback', '⌘K', 'Ctrl+Shift+K'], ['Find', '⌘F', 'Ctrl+Shift+F'],
    ['Broadcast to this tab', '⌘⇧B', 'Ctrl+Shift+B'], ['Next / previous tab', '⌘⇧] / ⌘⇧[', 'Ctrl+Tab / Ctrl+Shift+Tab'],
    ['Copy / paste', '⌘C / ⌘V', 'Ctrl+C (with a selection) or Ctrl+Shift+C / Ctrl+V or Ctrl+Shift+V'],
    ['Show / hide sidebar', '⌃⌘S', 'Ctrl+Shift+S'], ['Snippets', '⌃⌘P', 'Ctrl+Shift+P'],
    ['Bigger / smaller / normal text', '⌘= / ⌘- / ⌘0', 'Ctrl+= / Ctrl+- / Ctrl+0'], ['Settings', '⌘,', 'Ctrl+,'], ['Help guide', 'F1', 'F1'],
  ];
  const { m, close } = modal(`<h3>Keyboard Shortcuts</h3><div class="body"><div class="kbd">${rows.map(([a, mac, win]) => `<span>${a}</span><span><kbd>${esc(isMac ? mac : win)}</kbd></span>`).join('')}</div>
    <p class="note" style="margin-top:12px">In a disconnected session, press Enter to reconnect. During an automatic reconnect countdown, press Esc to cancel.</p></div>
    <div class="foot"><span class="spacer"></span><button class="btn primary" id="k-ok">Done</button></div>`);
  $('#k-ok', m).onclick = close;
}

// ------------------------------------------------------------------ actions
async function runAction(a) {
  const s = focusedSession();
  switch (a) {
    case 'newTab': openTab(localHost()); break;
    case 'quickConnect': $('#quick').focus(); break;
    case 'serial': serialDialog(); break;
    case 'newHost': {
      const sel = lib.hosts.find((h) => h.id === ui.selectedHost);
      editHost(await window.bt.invoke('lib:newHost', { folder: sel ? sel.folder : '' }), true);
      break;
    }
    case 'closePane': if (s) closePane(s.id); break;
    case 'closeTab': if (currentTab()) closeTab(currentTab()); break;
    case 'splitRight': split('row'); break;
    case 'splitDown': split('col'); break;
    case 'reconnect': if (s) window.bt.send('session:reconnect', s.id); break;
    case 'toggleLog': if (s) window.bt.send('session:log', s.id, !s.logging); break;
    case 'clear': if (s) { s.term.clear(); if (isLive(s)) window.bt.send('session:input', s.id, '\x0c'); } break;
    case 'break': if (s) window.bt.send('session:break', s.id); break;
    case 'copy': if (s) copySel(s); break;
    case 'paste': if (s) pasteInto(s); break;
    case 'selectAll': if (s) s.term.selectAll(); break;
    case 'find': openFind(s); break;
    case 'broadcast:off': case 'broadcast:tab': case 'broadcast:all':
      broadcast = a.split(':')[1]; renderToolbar(); renderPaneChrome(); renderStatus(); break;
    case 'broadcastToggle': broadcast = broadcast === 'off' ? 'tab' : 'off'; renderToolbar(); renderPaneChrome(); renderStatus(); break;
    case 'nextTab': case 'prevTab': {
      if (tabs.length < 2) break;
      const i = tabs.findIndex((t) => t.id === activeTab);
      selectTab(tabs[(i + (a === 'nextTab' ? 1 : -1) + tabs.length) % tabs.length].id);
      break;
    }
    case 'toggleSidebar': ui.sidebar = !ui.sidebar; renderSidebar(); renderToolbar(); break;
    case 'showSnippets': ui.sidebar = true; ui.page = 'snippets'; renderSidebar(); renderToolbar(); break;
    case 'showSnippetsToggle':
      if (ui.sidebar && ui.page === 'snippets') ui.page = 'hosts'; else { ui.sidebar = true; ui.page = 'snippets'; }
      renderSidebar(); renderToolbar(); break;
    case 'fontBigger': lib.settings.fontSize = Math.min(lib.settings.fontSize + 1, 36); settingsChanged(); break;
    case 'fontSmaller': lib.settings.fontSize = Math.max(lib.settings.fontSize - 1, 8); settingsChanged(); break;
    case 'fontReset': lib.settings.fontSize = isWin ? 14 : 13; settingsChanged(); break;
    case 'settings': openSettings(); break;
    case 'shortcuts': shortcutsDialog(); break;
    case 'importSecureCRT': {
      const r = await window.bt.invoke('import:securecrt');
      lib.hosts.push(...r.hosts);
      if (r.hosts.length) { lib.settings.expandedFolders = [...new Set([...lib.settings.expandedFolders, 'SecureCRT'])]; save(['hosts', 'settings']); }
      ui.msg = r.hosts.length
        ? `Imported ${r.hosts.length} SecureCRT session${r.hosts.length === 1 ? '' : 's'} into the SecureCRT folder.` + (r.existing ? ` ${r.existing} were already here.` : '') +
          (r.hadPasswords ? ' Saved passwords can\'t be copied from SecureCRT (they\'re locked with its passphrase) — edit a host and tick "Save password" where you want one.' : '')
        : 'No new SecureCRT sessions to import.';
      ui.page = 'hosts'; ui.sidebar = true; renderSidebar();
      break;
    }
    case 'importSSHConfig': {
      const hosts = await window.bt.invoke('import:sshconfig');
      lib.hosts.push(...hosts);
      if (hosts.length) save(['hosts']);
      ui.msg = hosts.length ? `Imported ${hosts.length} host${hosts.length === 1 ? '' : 's'} from ~/.ssh/config.` : 'No new hosts found in ~/.ssh/config.';
      ui.page = 'hosts'; ui.sidebar = true; renderSidebar();
      break;
    }
    case 'quitRequest': {
      const live = [...sessions.values()].filter((x) => x.host.kind !== 'local' && isLive(x));
      if (lib.settings.confirmClose && live.length) {
        const r = await confirmBox(live.length === 1 ? `Disconnect from ${hostName(live[0].host)} and quit?` : `Disconnect ${live.length} sessions and quit?`,
          'Connected sessions will be closed.', ['Quit', 'Cancel']);
        if (r !== 0) return;
      }
      window.bt.send('app:closeConfirmed');
      break;
    }
  }
}

function renderAll() { renderToolbar(); renderSidebar(); renderTabs(); renderPanes(); renderStatus(); }

// ------------------------------------------------------------------ events from main
window.bt.on('session:data', ({ id, data }) => { const s = sessions.get(id); if (s) s.term.write(data); });
window.bt.on('session:state', (p) => {
  const s = sessions.get(p.id);
  if (!s) return;
  const loggingChanged = s.logging !== p.logging;
  s.state = p.state; s.logging = p.logging; s.logFile = p.logFile; s.exitCode = p.exitCode; s.error = p.error;
  if (p.countdown !== undefined) {
    clearInterval(s.cdTimer);
    s.countdown = p.countdown;
    if (s.countdown > 0) s.cdTimer = setInterval(() => { s.countdown = Math.max(0, s.countdown - 1); if (!s.countdown) clearInterval(s.cdTimer); renderPaneChrome(); }, 1000);
  } else if (p.state === 'connecting' || p.state === 'connected') { clearInterval(s.cdTimer); s.countdown = 0; }
  renderTabs(); renderPaneChrome(); renderStatus();
  if (loggingChanged || s === focusedSession()) renderToolbar();
});
window.bt.on('session:toast', ({ id, text }) => { const s = sessions.get(id); if (s) toast(s, text); });
window.bt.on('host:updated', (h) => {
  const i = lib.hosts.findIndex((x) => x.id === h.id);
  if (i >= 0) lib.hosts[i] = h;
  for (const s of sessions.values()) if (s.host.id === h.id) s.host = { ...h };
});
window.bt.on('menu:action', (a) => runAction(a));

// Sidebar width drag
(() => {
  const r = $('#sidebar-resizer');
  r.onmousedown = (e) => {
    e.preventDefault();
    const move = (ev) => { $('#sidebar').style.width = Math.min(520, Math.max(200, ev.clientX)) + 'px'; };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  };
})();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!lib.settings.matchWindowToTheme) applyTheme(); });

// ------------------------------------------------------------------ start
(async () => {
  const r = await window.bt.invoke('lib:load');
  lib = r.data; platform = r.platform; isWin = platform === 'win32'; isMac = platform === 'darwin';
  pwIds = new Set(r.passwordIds); canEncrypt = r.canEncrypt; secureCRT = r.secureCRT; keywordSetFiles = r.keywordSets; appVersion = r.version;
  document.body.classList.add(isWin ? 'win' : isMac ? 'mac' : 'linux');
  applyTheme();
  openTab(localHost());
})();
