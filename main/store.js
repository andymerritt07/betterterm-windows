// Saved hosts, snippets, recent connections and settings (library.json, no secrets),
// plus passwords encrypted by the OS (Windows DPAPI / macOS Keychain via Electron safeStorage).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { app, safeStorage } = require('electron');
const { defaultRules } = require('../shared/themes');
const snippetData = require('../shared/snippets.json');

const isWin = process.platform === 'win32';
const dir = () => app.getPath('userData');
const libFile = () => path.join(dir(), 'library.json');
const pwFile = () => path.join(dir(), 'passwords.json');

function starterSnippets() {
  const list = snippetData.starters.filter((s) => isWin || s.folder !== 'Windows');
  if (!isWin) list.push(...snippetData.macStarters);
  return list.map((s) => ({ id: crypto.randomUUID(), ...s }));
}

function defaultSettings() {
  return {
    themeID: 'midnight',
    matchWindowToTheme: true,
    defaultFolderColor: 'yellow',
    folderColors: {},
    fontName: isWin ? 'Cascadia Mono' : 'Menlo',
    fontSize: isWin ? 14 : 13,
    cursorShape: 'block',
    cursorBlink: true,
    scrollback: 20000,
    copyOnSelect: false,
    rightClickPaste: false,
    confirmClose: true,
    logAll: false,
    logFolder: path.join(app.getPath('documents'), 'BetterTerm Logs'),
    highlightEnabled: true,
    highlightRules: defaultRules(),
    expandedFolders: [],
  };
}

function newHost(fields = {}) {
  return {
    id: crypto.randomUUID(), name: '', folder: '', kind: 'ssh', hostname: '', port: 22, username: '',
    savePassword: false, legacy: false, extraArgs: '', sshAlias: '', serialPort: '', baud: 9600,
    tabColor: 'none', logAuto: false, autoReconnect: false, notes: '', importKey: '', ...fields,
  };
}

// A library.json copied from BetterTerm for Mac uses different field names; convert them.
function fromMacHost(h) {
  if (!h || h.legacyAlgorithms === undefined && h.tabTag === undefined) return h;
  const out = { ...h, kind: String(h.kind || 'ssh').toLowerCase() };
  const map = { legacyAlgorithms: 'legacy', sshConfigAlias: 'sshAlias', serialDevice: 'serialPort', baudRate: 'baud', tabTag: 'tabColor', logAutomatically: 'logAuto' };
  for (const [mac, win] of Object.entries(map)) if (h[mac] !== undefined) { out[win] = h[mac] ?? ''; delete out[mac]; }
  if (out.importKey == null) out.importKey = '';
  if (out.sshAlias == null) out.sshAlias = '';
  if (isWin && out.serialPort && out.serialPort.startsWith('/dev/')) out.serialPort = '';
  return out;
}
function fromMacSettings(s) {
  const map = { scrollbackLines: 'scrollback', confirmCloseConnected: 'confirmClose', logAllSessions: 'logAll' };
  for (const [mac, win] of Object.entries(map)) if (s[mac] !== undefined) { s[win] = s[mac]; delete s[mac]; }
  delete s.theme;
  if (typeof s.cursorShape === 'string') s.cursorShape = s.cursorShape.toLowerCase();
  s.highlightRules = (s.highlightRules || []).map((r) => ({ ...r, color: macColor(r.color) }));
  if (isWin && s.logFolder && !/^[A-Za-z]:\\/.test(s.logFolder)) s.logFolder = defaultSettings().logFolder;
  if (isWin && ['Menlo', 'SF Mono', 'Monaco'].includes(s.fontName)) s.fontName = 'Cascadia Mono';
  return s;
}
const MAC_CODES = { 196: 'red', 160: 'red', 203: 'lightred', 214: 'orange', 208: 'orange', 221: 'yellow', 226: 'yellow', 114: 'green', 46: 'green',
  51: 'cyan', 80: 'teal', 117: 'lightblue', 75: 'blue', 33: 'blue', 177: 'pink', 141: 'purple', 250: 'gray', 245: 'gray' };
const macColor = (c) => MAC_CODES[c] || c;
// Swift's default date encoding is seconds since 1 Jan 2001.
const macDate = (d) => (typeof d === 'number' ? new Date((d + 978307200) * 1000).toISOString() : d);

class Store {
  constructor() {
    this.data = null;
  }

  load() {
    let d = null;
    try { d = JSON.parse(fs.readFileSync(libFile(), 'utf8')); } catch { /* first run */ }
    if (!d) {
      d = {
        hosts: [newHost({ name: 'Example switch (edit me)', folder: 'Examples', hostname: '192.0.2.10', username: 'admin', legacy: true })],
        snippets: starterSnippets(),
        recents: [],
        settings: defaultSettings(),
        snippetVersion: snippetData.version,
      };
    }
    d.settings = fromMacSettings({ ...defaultSettings(), ...(d.settings || {}) });
    d.hosts = (d.hosts || []).map((h) => newHost(fromMacHost(h)));
    d.recents = (d.recents || []).map((r) => ({ ...r, host: newHost(fromMacHost(r.host || {})), date: macDate(r.date) }));
    d.snippets = d.snippets || [];
    d.recents = d.recents || [];
    this.data = d;
    if ((d.snippetVersion || 0) < snippetData.version) { this.mergeStarterSnippets(); d.snippetVersion = snippetData.version; }
    this.save();
    return d;
  }

  save() {
    fs.mkdirSync(dir(), { recursive: true });
    const tmp = libFile() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, libFile());
  }

  /** Replaces the whole library with what the window sends (hosts, snippets, recents, settings). */
  update(partial) {
    for (const k of ['hosts', 'snippets', 'recents', 'settings']) if (partial[k] !== undefined) this.data[k] = partial[k];
    this.save();
  }

  mergeStarterSnippets() {
    const have = new Set(this.data.snippets.map((s) => s.folder + '\u0001' + s.text));
    for (const s of starterSnippets()) if (!have.has(s.folder + '\u0001' + s.text)) this.data.snippets.push(s);
    this.save();
    return this.data.snippets;
  }

  upsertHost(h) {
    const i = this.data.hosts.findIndex((x) => x.id === h.id);
    if (i >= 0) this.data.hosts[i] = h; else this.data.hosts.push(h);
    this.save();
  }

  // --- passwords -----------------------------------------------------------
  readPw() { try { return JSON.parse(fs.readFileSync(pwFile(), 'utf8')); } catch { return {}; } }
  writePw(m) { fs.writeFileSync(pwFile(), JSON.stringify(m), { mode: 0o600 }); }
  canEncrypt() { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } }
  setPassword(id, pw) {
    if (!this.canEncrypt()) throw new Error('Password encryption is not available on this computer.');
    const m = this.readPw();
    m[id] = safeStorage.encryptString(pw).toString('base64');
    this.writePw(m);
  }
  getPassword(id) {
    const v = this.readPw()[id];
    if (!v) return null;
    try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return null; }
  }
  hasPassword(id) { return !!this.readPw()[id]; }
  deletePassword(id) { const m = this.readPw(); if (m[id]) { delete m[id]; this.writePw(m); } }
  passwordIds() { return Object.keys(this.readPw()); }
}

// --- SecureCRT ---------------------------------------------------------------
function secureCRTConfig() {
  return isWin
    ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'VanDyke', 'Config')
    : path.join(os.homedir(), 'Library', 'Application Support', 'VanDyke', 'SecureCRT', 'Config');
}
const secureCRTInstalled = () => fs.existsSync(path.join(secureCRTConfig(), 'Sessions'));

function readIni(file) {
  const out = {};
  let text;
  try { text = fs.readFileSync(file, 'utf8').replace(/^﻿/, ''); } catch { return out; }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([SD]):"([^"]+)"=(.*)$/);
    if (m) out[m[2]] = m[1] === 'D' ? String(parseInt(m[3], 16) || 0) : m[3];
  }
  return out;
}

function tidyFolder(f) {
  const parts = f.split('/');
  while (parts.length > 1 && parts[0] === 'SecureCRT' && parts[1] === 'SecureCRT') parts.shift();
  return parts.join('/');
}

function importSecureCRT(existing) {
  const base = path.join(secureCRTConfig(), 'Sessions');
  const result = { hosts: [], skipped: 0, existing: 0, hadPasswords: 0 };
  const have = new Set(existing.map((h) => h.importKey).filter(Boolean));
  const walk = (d, rel) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) { walk(full, rel ? rel + '/' + e.name : e.name); continue; }
      if (!/\.ini$/i.test(e.name)) continue;
      const name = e.name.replace(/\.ini$/i, '');
      if (name === '__FolderData__' || name === 'Default') continue;
      const ini = readIni(full);
      const key = 'securecrt:' + (rel ? rel + '/' : '') + name;
      const h = newHost({
        name: (() => { try { return decodeURIComponent(name); } catch { return name; } })(),
        folder: tidyFolder(rel ? 'SecureCRT/' + rel : 'SecureCRT'),
        importKey: key,
        hostname: (ini['Hostname'] || '').trim(),
        username: ini['Username'] || '',
        logAuto: ini['Start Log Upon Connect'] === '1',
      });
      const proto = ini['Protocol Name'] || '';
      if (proto === 'SSH2' || proto === 'SSH1') { h.kind = 'ssh'; h.port = parseInt(ini['[SSH2] Port'], 10) || 22; }
      else if (proto === 'Telnet') { h.kind = 'telnet'; h.port = parseInt(ini['Port'], 10) || 23; }
      else if (proto === 'Serial') {
        h.kind = 'serial';
        const com = ini['Com Port'] || '';
        h.serialPort = isWin || !com || com.startsWith('/dev/') ? com : '/dev/' + com;
        h.baud = parseInt(ini['Baud Rate'], 10) || 9600;
      } else { result.skipped++; continue; }
      if (h.kind !== 'serial' && !h.hostname) { result.skipped++; continue; }
      if (ini['Password V2']) result.hadPasswords++;
      if (have.has(key)) { result.existing++; continue; }
      result.hosts.push(h);
    }
  };
  walk(base, '');
  result.hosts.sort((a, b) => (a.folder + '\u0001' + a.name).localeCompare(b.folder + '\u0001' + b.name));
  return result;
}

function keywordSets() {
  const d = path.join(secureCRTConfig(), 'Keywords');
  try { return fs.readdirSync(d).filter((f) => /\.ini$/i.test(f)).sort().map((f) => path.join(d, f)); } catch { return []; }
}

function importKeywords(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const matchCase = text.includes('D:"Match Case"=00000001');
  const rules = [];
  let section = '';
  const idx = (v) => (v < 48 ? 0 : v < 115 ? 1 : Math.floor((v - 35) / 40));
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    const end = l.lastIndexOf('"');
    if (!l.startsWith('"') || end <= 0) continue;
    const pattern = l.slice(1, end);
    const fields = l.slice(end + 1).split(',').map((s) => s.trim()).filter((s) => s !== '');
    const bgr = parseInt(fields[0], 16);
    if (Number.isNaN(bgr)) continue;
    if (pattern.startsWith('[*]')) { section = pattern.slice(3).replace(/_/g, ' '); continue; }
    try { new RegExp(pattern); } catch { continue; }
    const r = bgr & 255, g = (bgr >> 8) & 255, b = (bgr >> 16) & 255;
    if (r > 0xf0 && g > 0xf0 && b > 0xf0) continue;
    rules.push({
      name: section ? `${section}: ${pattern}` : pattern, pattern,
      color: String(16 + 36 * idx(r) + 6 * idx(g) + idx(b)),
      bold: fields.length > 1 && fields[1].endsWith('1'), enabled: true, caseInsensitive: !matchCase,
    });
  }
  return rules;
}

// --- ~/.ssh/config ------------------------------------------------------------
function parseSSHConfig(file = path.join(os.homedir(), '.ssh', 'config'), depth = 0) {
  if (depth > 3) return [];
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const out = []; let current = [];
  const flush = () => { out.push(...current); current = []; };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(\S+)\s*=?\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === 'host') {
      flush();
      for (const alias of value.split(/\s+/)) {
        if (/[*?!]/.test(alias)) continue;
        current.push(newHost({ name: alias, folder: 'SSH Config', sshAlias: alias, hostname: alias, importKey: 'ssh-config:' + alias }));
      }
    } else if (key === 'match') flush();
    else if (key === 'hostname') current.forEach((h) => { h.hostname = value; });
    else if (key === 'user') current.forEach((h) => { h.username = value; });
    else if (key === 'port') current.forEach((h) => { h.port = parseInt(value, 10) || 22; });
    else if (key === 'include' && !current.length) {
      for (const pat of value.split(/\s+/)) {
        let p = pat.replace(/^~/, os.homedir());
        if (!path.isAbsolute(p)) p = path.join(os.homedir(), '.ssh', p);
        if (p.includes('*')) {
          const d = path.dirname(p); const re = new RegExp('^' + path.basename(p).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
          try { for (const f of fs.readdirSync(d)) if (re.test(f)) out.push(...parseSSHConfig(path.join(d, f), depth + 1)); } catch { /* */ }
        } else out.push(...parseSSHConfig(p, depth + 1));
      }
    }
  }
  flush();
  return out;
}

module.exports = { Store, newHost, importSecureCRT, secureCRTInstalled, keywordSets, importKeywords, parseSSHConfig, starterSnippets };
