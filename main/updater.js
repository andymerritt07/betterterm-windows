// Checks GitHub Releases for a newer BetterTerm and asks before installing it.
const { app, dialog } = require('electron');

let getWin = () => null;
let checking = false;
let declined = null;
let autoUpdater = null;

function setup() {
  if (autoUpdater) return autoUpdater;
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  return autoUpdater;
}

const supported = () => app.isPackaged && process.platform === 'win32';

async function check(userInitiated) {
  const win = getWin();
  if (!supported()) {
    if (userInitiated) dialog.showMessageBox(win, { message: 'Updates are only checked in the installed Windows app.' });
    return;
  }
  if (checking) return;
  checking = true;
  try {
    const u = setup();
    const r = await u.checkForUpdates();
    const info = r && r.updateInfo;
    const newer = info && info.version && info.version !== app.getVersion() && r.isUpdateAvailable !== false;
    if (!newer) {
      if (userInitiated) await dialog.showMessageBox(win, { message: 'BetterTerm is up to date.', detail: `You have version ${app.getVersion()}.` });
      return;
    }
    if (!userInitiated && declined === info.version) return;
    let notes = typeof info.releaseNotes === 'string' ? info.releaseNotes.replace(/<[^>]+>/g, '').trim() : '';
    if (notes.length > 600) notes = notes.slice(0, 600) + '…';
    const res = await dialog.showMessageBox(win, {
      type: 'info',
      message: 'A new version of BetterTerm is available',
      detail: `New: ${info.version}\nYou have: ${app.getVersion()}` + (notes ? `\n\nWhat's new:\n${notes}` : '') +
        '\n\nBetterTerm will close and reopen with the new version. Open sessions will be disconnected.',
      buttons: ['Update & Restart', 'Later'], defaultId: 0, cancelId: 1, noLink: true,
    });
    if (res.response !== 0) { declined = info.version; return; }
    await u.downloadUpdate();
    u.quitAndInstall(true, true);
  } catch (e) {
    if (userInitiated) dialog.showMessageBox(win, { type: 'warning', message: "Couldn't check for updates", detail: String(e.message || e) });
  } finally {
    checking = false;
  }
}

function start(winGetter) {
  getWin = winGetter;
  if (!supported()) return;
  setTimeout(() => check(false), 5000);
  setInterval(() => check(false), 2 * 60 * 60 * 1000);
}

module.exports = { start, check };
