// Ways to talk to a device: a pseudo-terminal (SSH / local shell), Telnet, or a serial port.
// Each transport emits text through onData(string) and calls onExit(code) once.
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { StringDecoder } = require('string_decoder');

const isWin = process.platform === 'win32';

/** Finds the system's OpenSSH client (built into Windows 10/11). */
function sshPath() {
  if (!isWin) return '/usr/bin/ssh';
  const root = process.env.SystemRoot || 'C:\\Windows';
  for (const p of [path.join(root, 'System32', 'OpenSSH', 'ssh.exe'), path.join(root, 'Sysnative', 'OpenSSH', 'ssh.exe')]) {
    if (fs.existsSync(p)) return p;
  }
  return 'ssh.exe';
}

function localShell() {
  if (!isWin) return { file: process.env.SHELL || '/bin/zsh', args: ['-l'] };
  const pwsh = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe');
  if (fs.existsSync(pwsh)) return { file: pwsh, args: ['-NoLogo'] };
  return { file: 'powershell.exe', args: ['-NoLogo'] };
}

const LEGACY = [
  '-o', 'KexAlgorithms=+diffie-hellman-group14-sha1,diffie-hellman-group1-sha1,diffie-hellman-group-exchange-sha1',
  '-o', 'HostKeyAlgorithms=+ssh-rsa',
  '-o', 'PubkeyAcceptedAlgorithms=+ssh-rsa',
  '-o', 'Ciphers=+aes128-cbc,aes256-cbc,3des-cbc',
];

/** Splits "extra ssh options" on spaces, keeping quoted parts together. */
function splitArgs(s) {
  const out = []; let cur = ''; let q = null; let has = false;
  for (const ch of s || '') {
    if (q) { if (ch === q) q = null; else cur += ch; }
    else if (ch === '"' || ch === "'") { q = ch; has = true; }
    else if (/\s/.test(ch)) { if (cur || has) out.push(cur); cur = ''; has = false; }
    else cur += ch;
  }
  if (cur || has) out.push(cur);
  return out;
}

function sshArgs(host) {
  const args = ['-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3'];
  if (host.legacy) args.push(...LEGACY);
  args.push(...splitArgs(host.extraArgs));
  if (host.sshAlias) { args.push(host.sshAlias); return args; }
  if (host.port && Number(host.port) !== 22) args.push('-p', String(host.port));
  if (host.username) args.push('-l', host.username);
  args.push('--', host.hostname);
  return args;
}

class PtyTransport {
  constructor(file, args, cols, rows) {
    this.file = file; this.args = args; this.cols = cols; this.rows = rows;
    this.onData = () => {}; this.onExit = () => {};
  }
  start() {
    const pty = require('node-pty');
    const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'BetterTerm' };
    if (!isWin && !env.LANG) env.LANG = 'en_US.UTF-8';
    this.p = pty.spawn(this.file, this.args, {
      name: 'xterm-256color', cols: this.cols, rows: this.rows, cwd: os.homedir(), env,
      useConpty: isWin ? true : undefined,
    });
    this.p.onData((d) => this.onData(d));
    this.p.onExit(({ exitCode, signal }) => { this.p = null; this.onExit(signal ? -1 : exitCode); });
  }
  write(s) { try { this.p && this.p.write(s); } catch { /* closed */ } }
  resize(cols, rows) { try { this.p && this.p.resize(Math.max(cols, 2), Math.max(rows, 1)); } catch { /* closed */ } }
  stop() { try { this.p && this.p.kill(); } catch { /* gone */ } }
}

// Telnet option codes
const IAC = 255, DONT = 254, DO = 253, WONT = 252, WILL = 251, SB = 250, SE = 240;
const ECHO = 1, SGA = 3, TTYPE = 24, NAWS = 31, BINARY = 0;

/** Built-in Telnet client with the negotiation network gear expects. */
class TelnetTransport {
  constructor(host, port, cols, rows) {
    this.host = host; this.port = Number(port) || 23; this.cols = cols; this.rows = rows;
    this.onData = () => {}; this.onExit = () => {};
    this.state = 'data'; this.sb = []; this.naws = false; this.done = false;
    this.decoder = new StringDecoder('utf8');
  }
  start() {
    const s = net.createConnection({ host: this.host, port: this.port });
    this.sock = s;
    s.setNoDelay(true);
    s.on('data', (buf) => this.parse(buf));
    s.on('error', (e) => { this.onData(`\r\nConnection failed: ${e.message}\r\n`); this.finish(1); });
    s.on('close', () => this.finish(0));
  }
  finish(code) { if (this.done) return; this.done = true; try { this.sock.destroy(); } catch { /* */ } this.onExit(code); }
  raw(bytes) { try { this.sock.write(Buffer.from(bytes)); } catch { /* closed */ } }
  parse(buf) {
    const out = [];
    for (const b of buf) {
      switch (this.state) {
        case 'data': if (b === IAC) this.state = 'iac'; else out.push(b); break;
        case 'iac':
          if (b === IAC) { out.push(b); this.state = 'data'; }
          else if (b === DO || b === DONT || b === WILL || b === WONT) { this.verb = b; this.state = 'opt'; }
          else if (b === SB) { this.sb = []; this.state = 'sb'; }
          else this.state = 'data';
          break;
        case 'opt': this.negotiate(this.verb, b); this.state = 'data'; break;
        case 'sb': if (b === IAC) this.state = 'sbIac'; else this.sb.push(b); break;
        case 'sbIac':
          if (b === SE) { this.subneg(this.sb); this.state = 'data'; } else { this.sb.push(b); this.state = 'sb'; }
          break;
      }
    }
    if (out.length) this.onData(this.decoder.write(Buffer.from(out)));
  }
  negotiate(verb, opt) {
    if (verb === WILL) this.raw([IAC, (opt === ECHO || opt === SGA || opt === BINARY) ? DO : DONT, opt]);
    else if (verb === DO) {
      if (opt === TTYPE || opt === SGA || opt === BINARY) this.raw([IAC, WILL, opt]);
      else if (opt === NAWS) { this.raw([IAC, WILL, opt]); this.naws = true; this.resize(this.cols, this.rows); }
      else this.raw([IAC, WONT, opt]);
    } else if (verb === DONT) this.raw([IAC, WONT, opt]);
  }
  subneg(buf) {
    if (buf[0] === TTYPE && buf[1] === 1) this.raw([IAC, SB, TTYPE, 0, ...Buffer.from('XTERM-256COLOR'), IAC, SE]);
  }
  write(s) {
    const out = [];
    for (const b of Buffer.from(s, 'utf8')) {
      if (b === IAC) out.push(IAC, IAC);
      else if (b === 0x0d) out.push(0x0d, 0x00);
      else out.push(b);
    }
    this.raw(out);
  }
  resize(cols, rows) {
    this.cols = cols; this.rows = rows;
    if (!this.naws) return;
    const p = [];
    for (const v of [cols, rows]) for (const byte of [(v >> 8) & 255, v & 255]) { p.push(byte); if (byte === IAC) p.push(IAC); }
    this.raw([IAC, SB, NAWS, ...p, IAC, SE]);
  }
  stop() { try { this.sock.end(); this.sock.destroy(); } catch { /* */ } this.finish(0); }
}

/** Serial console (8-N-1, no flow control). */
class SerialTransport {
  constructor(port, baud) {
    this.port = port; this.baud = Number(baud) || 9600;
    this.onData = () => {}; this.onExit = () => {};
    this.decoder = new StringDecoder('utf8');
    this.done = false;
  }
  start() {
    const { SerialPort } = require('serialport');
    this.sp = new SerialPort({ path: this.port, baudRate: this.baud, dataBits: 8, parity: 'none', stopBits: 1, rtscts: false, autoOpen: false });
    this.sp.on('data', (b) => this.onData(this.decoder.write(b)));
    this.sp.on('close', () => this.finish(0));
    this.sp.on('error', (e) => this.onData(`\r\nSerial error: ${e.message}\r\n`));
    this.sp.open((err) => {
      if (err) {
        this.onData(`\r\nCould not open ${this.port}: ${err.message}. Is the cable plugged in, or is another app using the port?\r\n`);
        this.finish(1);
      }
    });
  }
  finish(code) { if (this.done) return; this.done = true; this.onExit(code); }
  write(s) { try { this.sp && this.sp.isOpen && this.sp.write(Buffer.from(s, 'utf8')); } catch { /* */ } }
  resize() {}
  sendBreak() {
    if (!this.sp || !this.sp.isOpen) return;
    this.sp.set({ brk: true }, () => setTimeout(() => this.sp && this.sp.isOpen && this.sp.set({ brk: false }), 300));
  }
  stop() { try { this.sp && this.sp.isOpen ? this.sp.close() : this.finish(0); } catch { this.finish(0); } }
}

async function listSerialPorts() {
  try {
    const { SerialPort } = require('serialport');
    const ports = await SerialPort.list();
    return ports
      .filter((p) => !/bluetooth|debug-console/i.test(p.path))
      .map((p) => ({ path: p.path, label: [p.path.replace(/^\/dev\//, ''), p.manufacturer || p.friendlyName].filter(Boolean).join(' — ') }));
  } catch {
    return [];
  }
}

module.exports = { sshPath, sshArgs, localShell, splitArgs, PtyTransport, TelnetTransport, SerialTransport, listSerialPorts, isWin };
