// One terminal session: connects a transport, colors its output, logs it, types a saved
// password at the prompt, retries old devices with legacy SSH algorithms, and reconnects.
const { PtyTransport, TelnetTransport, SerialTransport, sshPath, sshArgs, localShell } = require('./transports');
const { Highlighter, SessionLogger } = require('./filters');
const { byId } = require('../shared/themes');

const LEGACY_HINTS = ['Unable to negotiate', 'no matching key exchange method', 'no matching host key type', 'no matching cipher'];

function summary(h) {
  switch (h.kind) {
    case 'ssh': {
      if (h.sshAlias) return `ssh ${h.sshAlias}`;
      let s = h.username ? `${h.username}@${h.hostname}` : h.hostname;
      if (h.port && Number(h.port) !== 22) s += `:${h.port}`;
      return s;
    }
    case 'telnet': return `telnet ${h.hostname}` + (Number(h.port) !== 23 ? `:${h.port}` : '');
    case 'serial': return `${h.serialPort || 'Serial (choose port)'} @ ${h.baud || 9600}`;
    default: return 'Local shell';
  }
}
const displayName = (h) => (h.kind === 'local' ? 'Local' : (h.name || summary(h)));

class Session {
  /**
   * @param {object} opts { id, host, cols, rows, logging, store, emit(type, payload) }
   */
  constructor({ id, host, cols, rows, logging, store, emit }) {
    this.id = id; this.host = host; this.cols = cols || 80; this.rows = rows || 24;
    this.store = store; this.emit = emit;
    this.highlighter = new Highlighter();
    this.logger = null;
    this.wantLog = !!logging || host.logAuto || store.data.settings.logAll;
    this.state = 'connecting';
    this.attempt = 0;
    this.configure();
  }

  configure() {
    const s = this.store.data.settings;
    this.highlighter.configure(s.highlightRules, s.highlightEnabled, byId(s.themeID));
  }

  setState(state, extra = {}) {
    this.state = state;
    this.emit('session:state', { id: this.id, state, logging: !!this.logger, logFile: this.logger && this.logger.file, ...extra });
  }

  out(text) { this.emit('session:data', { id: this.id, data: text }); }

  note(text, color = '245') {
    this.out(`\r\n\x1b[38;5;${color}m[BetterTerm] ${text}\x1b[0m\r\n`);
  }

  start() {
    clearTimeout(this.reconnectTimer); this.reconnectTimer = null;
    this.stopping = false;
    this.sawLegacy = false;
    this.typedPassword = false;
    this.started = Date.now();
    this.tail = '';
    this.gotData = false;
    const h = this.host;
    if (this.wantLog && !this.logger) this.startLogging(true);
    else if (this.logger) this.logger.write(`----- connected ${new Date().toLocaleString()} -----\n`);
    this.setState('connecting');

    let t;
    try {
      if (h.kind === 'ssh') {
        this.note(`Connecting to ${summary(h)}…`);
        t = new PtyTransport(sshPath(), sshArgs(h), this.cols, this.rows);
      } else if (h.kind === 'telnet') {
        this.note(`Connecting to ${h.hostname} port ${h.port || 23} (Telnet — not encrypted)…`, '221');
        t = new TelnetTransport(h.hostname, h.port || 23, this.cols, this.rows);
      } else if (h.kind === 'serial') {
        if (!h.serialPort) throw new Error('Choose a serial port for this host first (edit the host).');
        this.note(`Opening ${h.serialPort} at ${h.baud || 9600} baud (8-N-1). Press Enter to wake the console.`);
        t = new SerialTransport(h.serialPort, h.baud || 9600);
      } else {
        const sh = localShell();
        t = new PtyTransport(sh.file, sh.args, this.cols, this.rows);
      }
      this.transport = t;
      t.onData = (d) => this.received(d);
      t.onExit = (code) => { if (this.transport === t) this.ended(code); };
      t.start();
    } catch (e) {
      this.transport = null;
      this.note(`Could not start: ${e.message}`, '203');
      this.note('Press Enter to try again.');
      this.setState('failed', { error: e.message });
    }
  }

  received(data) {
    if (!this.gotData) {
      this.gotData = true;
      setTimeout(() => { if (this.state === 'connecting' && this.transport) { this.attempt = 0; this.setState('connected'); } }, 1000);
    }
    if (this.logger) this.logger.append(data);
    const plain = data.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\x1b\][^\x07]*(\x07|\x1b\\)/g, '');
    this.tail = (this.tail + plain).slice(-400);

    if (this.host.kind === 'ssh' && !this.host.legacy && LEGACY_HINTS.some((s) => this.tail.includes(s))) this.sawLegacy = true;

    if (this.host.savePassword && !this.typedPassword && (this.host.kind === 'ssh' || this.host.kind === 'telnet')
        && Date.now() - this.started < 120000) {
      const lastLine = this.tail.split(/\r?\n/).pop();
      if (/password:\s*$/i.test(lastLine) && !/passphrase/i.test(lastLine)) {
        const pw = this.store.getPassword(this.host.id);
        if (pw) { this.typedPassword = true; this.transport.write(pw + '\r'); }
      }
    }
    this.out(this.highlighter.process(data));
  }

  ended(code) {
    const pending = this.highlighter.flush();
    if (pending) this.out(pending);
    this.transport = null;
    if (this.logger) this.logger.write(`----- disconnected ${new Date().toLocaleString()} -----\n`);
    if (this.stopping) { this.setState('ended', { exitCode: code }); return; }

    if (this.sawLegacy && !this.legacyRetried) {
      this.legacyRetried = true;
      this.host = { ...this.host, legacy: true };
      if (this.store.data.hosts.some((h) => h.id === this.host.id)) {
        this.store.upsertHost(this.host);
        this.emit('host:updated', this.host);
      }
      this.note('This device only supports older SSH algorithms. Turned on "Older device" for this host and retrying…', '221');
      this.start();
      return;
    }

    if (this.host.kind === 'local') {
      this.note('Shell exited. Press Enter to start a new one.');
      this.setState('ended', { exitCode: code });
      return;
    }
    this.note(code === -1 ? 'Disconnected (signal).' : `Disconnected (exit code ${code}).`, code ? '203' : '245');
    if (this.host.autoReconnect && code !== 0 && this.attempt < 50) {
      this.attempt++;
      const wait = Math.min(5 * this.attempt, 30);
      this.note(`Auto-reconnect in ${wait}s (attempt ${this.attempt}). Press Esc to cancel, Enter to reconnect now.`, '221');
      this.setState('ended', { exitCode: code, countdown: wait });
      this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; this.start(); }, wait * 1000);
      return;
    }
    this.note('Press Enter to reconnect, or close the tab.');
    this.setState('ended', { exitCode: code });
  }

  input(data) {
    if (this.transport) { this.transport.write(data); return; }
    if (this.reconnectTimer && data === '\x1b') {
      clearTimeout(this.reconnectTimer); this.reconnectTimer = null;
      this.note('Auto-reconnect cancelled. Press Enter to reconnect.');
      this.setState(this.state, { countdown: 0 });
      return;
    }
    if (data.includes('\r')) this.reconnect(true);
  }

  resize(cols, rows) {
    this.cols = cols; this.rows = rows;
    if (this.transport) this.transport.resize(cols, rows);
  }

  reconnect(quiet) {
    clearTimeout(this.reconnectTimer); this.reconnectTimer = null;
    if (this.transport) {
      const t = this.transport; this.transport = null; this.stopping = true;
      t.stop();
    }
    if (!quiet) this.note('Reconnecting…');
    this.start();
  }

  sendBreak() { if (this.transport && this.transport.sendBreak) this.transport.sendBreak(); }

  startLogging(auto) {
    if (this.logger) return;
    try {
      this.logger = new SessionLogger(this.store.data.settings.logFolder, displayName(this.host));
      this.logger.columns = () => this.cols;
      this.emit('session:toast', { id: this.id, text: `Logging to ${this.logger.file}` });
    } catch (e) {
      this.logger = null;
      this.emit('session:toast', { id: this.id, text: `Could not start logging: ${e.message}` });
    }
    if (!auto) this.setState(this.state);
  }

  stopLogging() {
    if (!this.logger) return;
    const f = this.logger.file;
    this.logger.close(); this.logger = null;
    this.emit('session:toast', { id: this.id, text: `Log saved: ${f}` });
    this.setState(this.state);
  }

  close() {
    clearTimeout(this.reconnectTimer);
    this.stopping = true;
    if (this.transport) { const t = this.transport; this.transport = null; t.stop(); }
    if (this.logger) { this.logger.close(); this.logger = null; }
  }
}

module.exports = { Session, summary, displayName };
