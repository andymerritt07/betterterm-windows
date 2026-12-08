// BetterTerm main process: window, menus, sessions, storage, imports, updates.
const { app, BrowserWindow, ipcMain, Menu, dialog, shell, nativeTheme } = require('electron');
const path = require('path');
const { Store, newHost, importSecureCRT, secureCRTInstalled, keywordSets, importKeywords, parseSSHConfig } = require('./store');
const { Session } = require('./session');
const { listSerialPorts } = require('./transports');
const updater = require('./updater');

const isMac = process.platform === 'darwin';
const GUIDE_URL = 'https://github.com/andymerritt07/betterterm-windows/blob/main/GUIDE.md';

// On a Mac (for testing) keep this app's data apart from the native Mac BetterTerm, which
// uses ~/Library/Application Support/BetterTerm with a different file format.
if (process.platform !== 'win32') app.setPath('userData', path.join(app.getPath('appData'), 'BetterTerm for Windows (test)'));

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

const store = new Store();
const sessions = new Map();
let win = null;
let allowClose = false;

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// Shortcuts: Cmd on the Mac; Ctrl+Shift on Windows so plain Ctrl keys still reach the device.
const K = (mac, other) => (isMac ? mac : other);
const act = (action) => () => send('menu:action', action);

function buildMenu() {
  const template = [
    ...(isMac ? [{ role: 'appMenu', submenu: [
      { role: 'about' }, { label: 'Check for Updates…', click: () => updater.check(true) }, { type: 'separator' },
      { label: 'Settings…', accelerator: 'Cmd+,', click: act('settings') }, { type: 'separator' },
      { role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit' },
    ] }] : []),
    { label: 'File', submenu: [
      { label: 'New Local Shell Tab', accelerator: K('Cmd+T', 'Ctrl+Shift+T'), click: act('newTab') },
      { label: 'Quick Connect…', accelerator: K('Cmd+L', 'Ctrl+Shift+Q'), click: act('quickConnect') },
      { label: 'Serial Console…', accelerator: K('Cmd+Shift+O', 'Ctrl+Shift+O'), click: act('serial') },
      { label: 'New Saved Host…', accelerator: K('Cmd+Shift+N', 'Ctrl+Shift+N'), click: act('newHost') },
      { type: 'separator' },
      { label: 'Import from SecureCRT', click: act('importSecureCRT') },
      { label: 'Import Hosts from ~/.ssh/config', click: act('importSSHConfig') },
      { type: 'separator' },
      { label: 'Close Pane', accelerator: K('Cmd+W', 'Ctrl+Shift+W'), click: act('closePane') },
      { label: 'Close Tab', accelerator: K('Cmd+Shift+W', 'Ctrl+F4'), click: act('closeTab') },
      ...(isMac ? [] : [{ type: 'separator' }, { label: 'Settings…', accelerator: 'Ctrl+,', click: act('settings') },
        { type: 'separator' }, { label: 'Exit', role: 'quit' }]),
    ] },
    { label: 'Edit', submenu: [
      { label: 'Copy', accelerator: K('Cmd+C', 'Ctrl+Shift+C'), click: act('copy') },
      { label: 'Paste', accelerator: K('Cmd+V', 'Ctrl+Shift+V'), click: act('paste') },
      { label: 'Select All', accelerator: K('Cmd+A', 'Ctrl+Shift+A'), click: act('selectAll') },
      { type: 'separator' },
      { label: 'Find…', accelerator: K('Cmd+F', 'Ctrl+Shift+F'), click: act('find') },
    ] },
    { label: 'Session', submenu: [
      { label: 'Split Right', accelerator: K('Cmd+D', 'Ctrl+Shift+D'), click: act('splitRight') },
      { label: 'Split Down', accelerator: K('Cmd+Shift+D', 'Ctrl+Shift+E'), click: act('splitDown') },
      { type: 'separator' },
      { label: 'Reconnect', accelerator: K('Cmd+R', 'Ctrl+Shift+R'), click: act('reconnect') },
      { label: 'Start / Stop Logging', accelerator: K('Cmd+Shift+L', 'Ctrl+Shift+L'), click: act('toggleLog') },
      { label: 'Clear Scrollback', accelerator: K('Cmd+K', 'Ctrl+Shift+K'), click: act('clear') },
      { label: 'Send Break (serial)', click: act('break') },
      { type: 'separator' },
      { label: 'Broadcast Typing', submenu: [
        { label: 'Off', click: act('broadcast:off') },
        { label: 'All panes in this tab', click: act('broadcast:tab') },
        { label: 'All open sessions', click: act('broadcast:all') },
      ] },
      { label: 'Broadcast to This Tab (again to stop)', accelerator: K('Cmd+Shift+B', 'Ctrl+Shift+B'), click: act('broadcastToggle') },
      { type: 'separator' },
      { label: 'Next Tab', accelerator: K('Cmd+Shift+]', 'Ctrl+Tab'), click: act('nextTab') },
      { label: 'Previous Tab', accelerator: K('Cmd+Shift+[', 'Ctrl+Shift+Tab'), click: act('prevTab') },
    ] },
    { label: 'View', submenu: [
      { label: 'Show / Hide Sidebar', accelerator: K('Ctrl+Cmd+S', 'Ctrl+Shift+S'), click: act('toggleSidebar') },
      { label: 'Show Snippets', accelerator: K('Ctrl+Cmd+P', 'Ctrl+Shift+P'), click: act('showSnippets') },
      { type: 'separator' },
      { label: 'Bigger Text', accelerator: 'CmdOrCtrl+=', click: act('fontBigger') },
      { label: 'Smaller Text', accelerator: 'CmdOrCtrl+-', click: act('fontSmaller') },
      { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: act('fontReset') },
      { type: 'separator' },
      { label: 'Toggle Full Screen', role: 'togglefullscreen' },
      ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }]),
    ] },
    { label: 'Help', submenu: [
      { label: 'BetterTerm Help', accelerator: 'F1', click: () => shell.openExternal(GUIDE_URL) },
      { label: 'Keyboard Shortcuts', click: act('shortcuts') },
      ...(isMac ? [] : [{ type: 'separator' }, { label: 'Check for Updates…', click: () => updater.check(true) },
        { label: `About BetterTerm`, click: () => dialog.showMessageBox(win, {
          type: 'info', title: 'About BetterTerm', message: `BetterTerm ${app.getVersion()}`,
          detail: 'SSH, Telnet and serial console for network engineers.\nhttps://github.com/andymerritt07/betterterm-windows',
        }) }]),
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 520,
    title: 'BetterTerm', backgroundColor: '#14161B', show: false,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, sandbox: false, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  if (!app.isPackaged) {
    win.webContents.on('console-message', (e) => console.log(`[window ${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`));
  }
  win.on('close', (e) => {
    if (allowClose) return;
    e.preventDefault();
    send('menu:action', 'quitRequest');
  });
  win.on('closed', () => { win = null; });
  // Links open in the browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

// ---------------------------------------------------------------- IPC
ipcMain.handle('lib:load', () => ({
  data: store.data,
  platform: process.platform,
  version: app.getVersion(),
  passwordIds: store.passwordIds(),
  canEncrypt: store.canEncrypt(),
  secureCRT: secureCRTInstalled(),
  keywordSets: keywordSets(),
}));
ipcMain.handle('lib:update', (_e, partial) => {
  store.update(partial);
  if (partial.settings) for (const s of sessions.values()) s.configure();
  return true;
});
ipcMain.handle('lib:newHost', (_e, fields) => newHost(fields));
ipcMain.handle('snippets:merge', () => store.mergeStarterSnippets());

ipcMain.handle('pw:set', (_e, id, pw) => { store.setPassword(id, pw); return store.passwordIds(); });
ipcMain.handle('pw:delete', (_e, id) => { store.deletePassword(id); return store.passwordIds(); });

ipcMain.handle('session:create', (_e, opts) => {
  const s = new Session({ ...opts, store, emit: send });
  sessions.set(opts.id, s);
  s.start();
  return true;
});
ipcMain.on('session:input', (_e, id, data) => { const s = sessions.get(id); if (s) s.input(data); });
ipcMain.on('session:resize', (_e, id, cols, rows) => { const s = sessions.get(id); if (s) s.resize(cols, rows); });
ipcMain.on('session:reconnect', (_e, id) => { const s = sessions.get(id); if (s) s.reconnect(false); });
ipcMain.on('session:log', (_e, id, on) => { const s = sessions.get(id); if (s) (on ? s.startLogging(false) : s.stopLogging()); });
ipcMain.on('session:break', (_e, id) => { const s = sessions.get(id); if (s) s.sendBreak(); });
ipcMain.on('session:close', (_e, id) => { const s = sessions.get(id); if (s) { s.close(); sessions.delete(id); } });
ipcMain.on('session:setHost', (_e, id, host) => { const s = sessions.get(id); if (s) s.host = host; });

ipcMain.handle('import:securecrt', () => importSecureCRT(store.data.hosts));
ipcMain.handle('import:sshconfig', () => {
  const have = new Set(store.data.hosts.map((h) => h.importKey).filter(Boolean));
  return parseSSHConfig().filter((h) => !have.has(h.importKey));
});
ipcMain.handle('import:keywords', (_e, file) => importKeywords(file));
ipcMain.handle('serial:list', () => listSerialPorts());

ipcMain.handle('menu:popup', (_e, items) => new Promise((resolve) => {
  let chosen = null;
  const build = (list) => list.map((it) => {
    if (it.type === 'separator') return { type: 'separator' };
    const m = { label: it.label, enabled: it.enabled !== false, type: it.checked !== undefined ? 'checkbox' : 'normal', checked: !!it.checked };
    if (it.submenu) m.submenu = build(it.submenu); else m.click = () => { chosen = it.id; };
    return m;
  });
  Menu.buildFromTemplate(build(items)).popup({ window: win, callback: () => setTimeout(() => resolve(chosen), 0) });
}));
ipcMain.handle('dialog:confirm', async (_e, { message, detail, buttons, type }) => {
  const r = await dialog.showMessageBox(win, { type: type || 'question', message, detail, buttons, defaultId: 0, cancelId: buttons.length - 1, noLink: true });
  return r.response;
});
ipcMain.handle('dialog:folder', async (_e, current) => {
  const r = await dialog.showOpenDialog(win, { defaultPath: current, properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Use This Folder' });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.on('shell:open', (_e, p) => shell.openPath(p));
ipcMain.on('shell:show', (_e, p) => shell.showItemInFolder(p));
ipcMain.on('shell:external', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
ipcMain.on('app:theme', (_e, mode) => { nativeTheme.themeSource = mode; });
ipcMain.on('app:closeConfirmed', () => { allowClose = true; for (const s of sessions.values()) s.close(); if (win) win.close(); });
ipcMain.on('app:checkUpdates', () => updater.check(true));

// ---------------------------------------------------------------- lifecycle
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  app.setAppUserModelId('com.andymerritt.betterterm');
  store.load();
  buildMenu();
  createWindow();
  updater.start(() => win);
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { for (const s of sessions.values()) s.close(); });
