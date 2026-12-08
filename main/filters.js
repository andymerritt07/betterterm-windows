// Keyword highlighting and clean plain-text session logs (ports of the Mac app's TextFilters).
const fs = require('fs');
const path = require('path');
const { sgr } = require('../shared/themes');

/** Colors keywords in output. Escape sequences pass through untouched, text the device
 *  already colored is left alone, and full-screen programs (vi, top) are skipped. */
class Highlighter {
  constructor() {
    this.rules = [];
    this.enabled = true;
    this.esc = 'normal';
    this.csi = '';
    this.colored = false;
    this.altScreen = false;
    this.pending = '';
  }

  configure(rules, enabled, theme) {
    this.enabled = enabled;
    this.rules = [];
    for (const r of rules || []) {
      if (!r.enabled) continue;
      try {
        this.rules.push({ re: new RegExp(r.pattern, 'g' + (r.caseInsensitive ? 'i' : '')), sgr: sgr(theme, r.color, r.bold) });
      } catch { /* skip invalid patterns */ }
    }
  }

  flush() { const p = this.pending; this.pending = ''; return this.colorize(p); }

  process(input) {
    if (!this.enabled || !this.rules.length) return input;
    const text = this.pending + input;
    this.pending = '';
    let out = '';
    let run = '';
    const endRun = () => {
      if (run) { out += (this.colored || this.altScreen) ? run : this.colorize(run); run = ''; }
    };
    for (const ch of text) {
      const c = ch.codePointAt(0);
      switch (this.esc) {
        case 'normal':
          if (c === 0x1b) { endRun(); this.esc = 'esc'; out += ch; }
          else if (c < 0x20 || c === 0x7f) { endRun(); out += ch; }
          else run += ch;
          break;
        case 'esc':
          out += ch;
          if (ch === '[') { this.esc = 'csi'; this.csi = ''; }
          else if (ch === ']' || ch === 'P' || ch === '_') this.esc = 'osc';
          else if (c >= 0x20 && c <= 0x2f) this.esc = 'other';
          else this.esc = 'normal';
          break;
        case 'other':
          out += ch;
          if (c >= 0x30) this.esc = 'normal';
          break;
        case 'csi':
          out += ch;
          if (c >= 0x40 && c <= 0x7e) { this.handleCSI(ch); this.esc = 'normal'; } else this.csi += ch;
          break;
        case 'osc':
          out += ch;
          if (c === 0x07) this.esc = 'normal'; else if (c === 0x1b) this.esc = 'oscEsc';
          break;
        case 'oscEsc':
          out += ch;
          this.esc = ch === '\\' ? 'normal' : 'osc';
          break;
      }
    }
    // Hold back a trailing partial word in big chunks so an IP or MAC split across reads still gets colored.
    if (run) {
      const m = run.match(/[0-9A-Za-z.:\-/%_\u0080-￿]*$/);
      const tail = m ? m[0] : '';
      if (input.length > 64 && tail.length && tail.length < run.length && tail.length < 64 && !(this.colored || this.altScreen)) {
        this.pending = tail;
        run = run.slice(0, run.length - tail.length);
      }
      endRun();
    }
    return out;
  }

  handleCSI(final) {
    const p = this.csi;
    if (final === 'm') {
      const codes = p.split(';').map((x) => parseInt(x, 10) || 0);
      const resets = new Set([0, 22, 23, 24, 25, 27, 28, 29, 39, 49]);
      this.colored = !codes.every((x) => resets.has(x));
    } else if ((final === 'h' || final === 'l') && p.startsWith('?')) {
      const modes = p.slice(1).split(';');
      if (modes.some((m) => m === '1049' || m === '47' || m === '1047')) this.altScreen = final === 'h';
    }
  }

  colorize(run) {
    if (!run || run.length >= 16384) return run;
    const spans = [];
    for (const rule of this.rules) {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(run)) !== null) {
        if (m[0].length === 0) { rule.re.lastIndex++; continue; }
        const s = m.index, e = s + m[0].length;
        if (!spans.some((x) => s < x.e && e > x.s)) spans.push({ s, e, sgr: rule.sgr });
      }
    }
    if (!spans.length) return run;
    spans.sort((a, b) => a.s - b.s);
    let out = '', pos = 0;
    for (const sp of spans) {
      out += run.slice(pos, sp.s) + sp.sgr + run.slice(sp.s, sp.e) + '\x1b[0m';
      pos = sp.e;
    }
    return out + run.slice(pos);
  }
}

function stamp() { return new Date().toLocaleString(); }

/** Writes a readable transcript: escape codes removed; carriage returns, backspaces,
 *  erase-line and line wrapping applied the way the screen showed them. */
class SessionLogger {
  constructor(folder, name) {
    fs.mkdirSync(folder, { recursive: true });
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const when = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}`;
    const safe = name.replace(/[/:\\?%*|"<>]/g, '_');
    this.file = path.join(folder, `${safe}_${when}.log`);
    this.fd = fs.openSync(this.file, 'a', 0o600);
    this.columns = () => 80;
    this.esc = 0; this.csi = '';
    this.done = []; this.row = []; this.cursor = 0;
    this.write(`===== BetterTerm log: ${name} — started ${stamp()} =====\n`);
  }

  write(text) { this.flushLine(false); fs.writeSync(this.fd, text); }

  put(ch) {
    const cols = Math.max(this.columns(), 2);
    if (this.cursor >= cols) { this.done.push(this.row.join('')); this.row = []; this.cursor = 0; }
    if (this.cursor < this.row.length) this.row[this.cursor] = ch;
    else { while (this.row.length < this.cursor) this.row.push(' '); this.row.push(ch); }
    this.cursor++;
  }

  flushLine(force) {
    if (!force && !this.row.length && !this.done.length) return;
    const line = (this.done.join('') + this.row.join('')).replace(/ +$/, '') + (process.platform === 'win32' ? '\r\n' : '\n');
    fs.writeSync(this.fd, line);
    this.done = []; this.row = []; this.cursor = 0;
  }

  handleCSI(final) {
    const n = parseInt(this.csi.replace(/[^0-9]/g, ''), 10) || 0;
    switch (final) {
      case 'K':
        if (n === 0 && this.cursor < this.row.length) this.row.length = this.cursor;
        else if (n === 2) this.row = [];
        break;
      case 'C': this.cursor += Math.max(n, 1); break;
      case 'D': this.cursor = Math.max(0, this.cursor - Math.max(n, 1)); break;
      case 'G': this.cursor = Math.max(0, Math.max(n, 1) - 1); break;
      case 'P': if (this.cursor < this.row.length) this.row.splice(this.cursor, Math.max(n, 1)); break;
    }
  }

  append(text) {
    for (const ch of text) {
      const c = ch.codePointAt(0);
      if (this.esc === 1) {
        if (ch === '[') { this.esc = 2; this.csi = ''; }
        else if (ch === ']' || ch === 'P' || ch === '_') this.esc = 3;
        else this.esc = 0;
        continue;
      }
      if (this.esc === 2) { if (c >= 0x40 && c <= 0x7e) { this.handleCSI(ch); this.esc = 0; } else this.csi += ch; continue; }
      if (this.esc === 3) { if (c === 0x07) this.esc = 0; else if (c === 0x1b) this.esc = 4; continue; }
      if (this.esc === 4) { this.esc = ch === '\\' ? 0 : 3; continue; }
      if (c === 0x1b) this.esc = 1;
      else if (c === 0x0d) this.cursor = 0;
      else if (c === 0x0a) this.flushLine(true);
      else if (c === 0x08) this.cursor = Math.max(0, this.cursor - 1);
      else if (c === 0x09) { do { this.put(' '); } while (this.cursor % 8 !== 0); }
      else if (c >= 0x20 && c !== 0x7f) this.put(ch);
    }
  }

  close() {
    try {
      this.flushLine(false);
      fs.writeSync(this.fd, `===== log closed ${stamp()} =====\n`);
      fs.closeSync(this.fd);
    } catch { /* already closed */ }
  }
}

module.exports = { Highlighter, SessionLogger };
