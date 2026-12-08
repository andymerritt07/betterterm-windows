# BetterTerm for Windows: Help Guide

BetterTerm is an SSH client and terminal for Windows, built for network work. It puts tabs and split panes in one window and keeps your saved hosts in a sidebar of folders. It covers SSH, Telnet and serial console, one-click session logging, colored keywords, ready-made command snippets for Cisco switches and wireless controllers, and typing into several sessions at once.

**Contents**

1. [Installing and updating](#1-installing-and-updating)
2. [The window at a glance](#2-the-window-at-a-glance)
3. [Connecting](#3-connecting)
4. [Saved hosts and folders](#4-saved-hosts-and-folders)
5. [Tabs and split panes](#5-tabs-and-split-panes)
6. [Copy and paste](#6-copy-and-paste)
7. [Snippets (saved commands)](#7-snippets-saved-commands)
8. [Broadcast typing](#8-broadcast-typing)
9. [Logging sessions to a file](#9-logging-sessions-to-a-file)
10. [Serial console](#10-serial-console)
11. [Saved passwords](#11-saved-passwords)
12. [Moving from SecureCRT or ~/.ssh/config](#12-moving-from-securecrt-or-sshconfig)
13. [Look and feel](#13-look-and-feel)
14. [Settings reference](#14-settings-reference)
15. [Keyboard shortcuts](#15-keyboard-shortcuts)
16. [Troubleshooting](#16-troubleshooting)
17. [Where your data is kept](#17-where-your-data-is-kept)

---

## 1. Installing and updating

**Install:** open PowerShell and paste:

```powershell
irm https://raw.githubusercontent.com/andymerritt07/betterterm-windows/main/install.ps1 | iex
```

Or download `BetterTerm-Setup-<version>.exe` from the [Releases page](https://github.com/andymerritt07/betterterm-windows/releases/latest) and double-click it.

- It installs for your Windows account only, into `%LOCALAPPDATA%\Programs\BetterTerm`. No admin rights are needed.
- It adds BetterTerm to the Start menu and the desktop.
- The installer isn't code-signed, so Windows SmartScreen may say **"Windows protected your PC"**. Click **More info**, then **Run anyway**.

**Updating:** BetterTerm checks for a new version when it starts and every two hours. When one is ready it asks you, and **Update & Restart** installs it. You can also choose **Help > Check for Updates…**.

**Uninstalling:** Settings > Apps > Installed apps > BetterTerm > Uninstall. Your saved hosts stay in `%APPDATA%\BetterTerm` until you delete that folder.

**Requirements:** Windows 10 (1809 or later) or Windows 11, 64-bit. SSH uses the OpenSSH client that comes with Windows. If it's missing, see [Troubleshooting](#16-troubleshooting).

---

## 2. The window at a glance

- **Toolbar** (top): Sidebar, New Tab, Quick Connect, Split Right, Split Down, Reconnect, Logging, Broadcast, Snippets, Theme and Settings.
- **Sidebar** (left): two pages, **Sessions** (your saved hosts and recent connections) and **Snippets** (saved commands).
- **Tab strip:** one tab per window of work. Each tab can hold several panes.
- **Terminal:** where the session runs.
- **Status bar** (bottom): the focused session's state and address, its size in columns × rows, whether it's being logged, and how many tabs are open.

---

## 3. Connecting

### Quick Connect

Type into the **Quick connect** box in the toolbar (**Ctrl+Shift+Q**) and press **Enter**:

| You type | What happens |
| --- | --- |
| `10.1.1.1` | SSH to 10.1.1.1 |
| `admin@10.1.1.1` | SSH as admin |
| `admin@10.1.1.1:2222` | SSH on port 2222 |
| `ssh -p 2222 -l admin 10.1.1.1` | The same, written as an ssh command |

Quick Connect is for SSH. For Telnet, or for extra ssh options such as a jump host, save a host (below). If the address matches a saved host, BetterTerm uses that host.

### Opening a saved host

- **Double-click** a host in the sidebar, or select it and press **Enter**.
- **Right-click** a host for **Connect in New Tab**, **Connect in Split Right** or **Connect in Split Down**.

### Reconnecting

When a session ends, the tab shows a grey dot and the terminal says so.

- Press **Enter** in the terminal to reconnect.
- Or press **Ctrl+Shift+R**, or click **Reconnect** in the toolbar.
- Hosts with **Reconnect automatically** turned on try again by themselves: after 5 seconds, then 10, up to every 30 seconds. Press **Esc** to stop the countdown.

### Older switches and controllers

Old IOS switches and AireOS controllers only offer SSH algorithms that modern OpenSSH turns off. When a device refuses to connect for that reason, BetterTerm turns on **Older device** for the host and tries again by itself. You can also tick it in the host editor.

### How SSH works in BetterTerm

BetterTerm runs Windows' own `ssh.exe` (OpenSSH) inside the terminal. That means:

- Your keys in `%USERPROFILE%\.ssh`, `%USERPROFILE%\.ssh\config` and the OpenSSH Authentication Agent service all work as usual.
- The first time you connect to a device, ssh asks you to accept its host key. Type `yes`.
- Known host keys are kept in `%USERPROFILE%\.ssh\known_hosts`.

---

## 4. Saved hosts and folders

### Adding a host

Choose **File > New Saved Host…** (**Ctrl+Shift+N**), or **New Tab ▾ > New Saved Host…**.

- **Name:** how it shows in the sidebar.
- **Folder:** type a folder name. Use `/` for subfolders, for example `Sites/Dallas/IDF-2`.
- **Connection type:** SSH, Telnet or Serial. Choosing Telnet sets the port to 23.
- **Host name or IP, Port, Username.**
- **Save password:** see [Saved passwords](#11-saved-passwords).
- **Older device:** allow legacy SSH algorithms (old IOS, AireOS WLCs).
- **Extra ssh options:** anything else to pass to ssh, such as `-J jumphost` or `-i C:\keys\lab.pem`.
- **Tab color:** colors the tab, so production gear stands out.
- **Log this session to a file automatically** and **Reconnect automatically if the connection drops.**
- **Notes:** free text. The sidebar search looks in notes too.

Click **Connect** to save and open it, or **Save** to save only.

### The Sessions sidebar

- **Search** filters hosts by name, address, folder or notes.
- **Click a folder** to open or close it. **Collapse All Folders** is under **More**.
- **Right-click a folder** for **Folder Color**. Subfolders take their parent's color unless they have their own. **Clear Colors of Subfolders** resets them.
- **Right-click a host** for Connect, Edit…, Duplicate and Delete.
- **Recent** lists hosts and quick connects you opened lately. Right-click for **Remove from Recent** or **Clear Recent**.
- A key icon marks hosts with a saved password.

---

## 5. Tabs and split panes

- **New local tab:** **Ctrl+Shift+T** opens PowerShell (PowerShell 7 if it's installed).
- **Split Right** (**Ctrl+Shift+D**) and **Split Down** (**Ctrl+Shift+E**) split the focused pane. The new pane opens the same host, or a local shell.
- **Drag the divider** between panes to resize them.
- **Click a pane** to focus it. The focused pane has a colored outline.
- **Close Pane:** **Ctrl+Shift+W**. **Close Tab:** **Ctrl+F4** or the × on the tab.
- **Next / previous tab:** **Ctrl+Tab** and **Ctrl+Shift+Tab**.
- **Right-click a tab** for **Duplicate Tab**, **Reconnect** and **Close Tab**.
- If **Ask before closing a connected session** is on, BetterTerm asks before it closes live sessions, including when you quit.

---

## 6. Copy and paste

| To | Do |
| --- | --- |
| Copy | Select text, then **Ctrl+C** (with nothing selected, Ctrl+C sends Ctrl-C to the device as usual) or **Ctrl+Shift+C** or **Ctrl+Insert** |
| Paste | **Ctrl+V**, **Ctrl+Shift+V** or **Shift+Insert** |
| Find in the scrollback | **Ctrl+Shift+F** |
| Select all | **Ctrl+Shift+A** |

**PuTTY style:** in Settings > General you can turn on **Copy text as soon as it is selected** and **Right-click pastes**. With right-click paste off, right-clicking the terminal shows a menu with Copy, Paste, Send Snippet, Clear Scrollback and more.

Pasting several lines into a device sends them one after another, exactly as typed.

---

## 7. Snippets (saved commands)

Open the **Snippets** page of the sidebar (**Ctrl+Shift+P**, or the **Snippets** button).

- **Click ▶** next to a snippet to send it to the focused session. If broadcast is on, it goes to every broadcast target.
- **Double-click** a snippet to send it too. **Right-click** it to edit, duplicate or delete it.
- **Search** filters by name or command.
- **Right-click the terminal > Send Snippet** picks one without opening the sidebar.

### Built-in snippets

BetterTerm comes with ready-made commands, in folders:

- **Cisco – Basics**: show version, running config, logs, CPU, memory, users and more.
- **Cisco – Switching**: interfaces, VLANs, trunks, spanning tree, MAC table, PoE, port-channels, errors, CDP/LLDP.
- **Cisco – Catalyst 9000**: StackWise, redundancy, install mode, platform resources.
- **Wireless – 9800 WLC** and **Wireless – 9800 WLC Troubleshooting**: APs, clients, WLANs, RF, radioactive traces.
- **Wireless – AireOS WLC (legacy)**: for older controllers. This folder starts closed.
- **Windows**: `ipconfig`, `netsh wlan`, `tracert`, `Test-NetConnection` and similar.

If you delete some, **Add Built-ins** at the bottom of the page puts back any that are missing. It never duplicates ones you have.

### Making your own

Click **New Snippet**. Give it a name, a folder and the commands, one per line. Each line is sent followed by Enter.

---

## 8. Broadcast typing

Broadcast sends what you type to several sessions at once, for example to run the same command on a stack of switches.

- **Broadcast ▾ > All panes in this tab**: everything you type goes to every pane in the current tab. **Ctrl+Shift+B** turns this on and off.
- **Broadcast ▾ > All open sessions**: every session in every tab.
- **Off**: back to normal.

While broadcast is on, the toolbar button and the affected panes are highlighted in orange. Snippets follow broadcast too.

---

## 9. Logging sessions to a file

- **Start or stop:** **Ctrl+Shift+L**, or the **Logging** button. A red dot shows on the tab while it's logging.
- **Where:** `Documents\BetterTerm Logs`, unless you pick another folder in Settings > Logging.
- **File name:** `<host name>_YYYY-MM-DD_HH-mm-ss.log`.
- **What's in it:** plain text without color codes, with Windows line endings so Notepad shows it properly.
- **Always log one host:** tick **Log this session to a file automatically** on that host. **Always log everything:** Settings > Logging > **Log every session automatically**.

---

## 10. Serial console

1. Plug in your USB console cable.
2. Choose **File > Serial Console…** (**Ctrl+Shift+O**), or **New Tab ▾ > Serial Console…**.
3. Pick the **Port** (for example `COM3`) and the **Speed (baud)**.
   - Cisco consoles use **9600**, the default.
   - Settings are always 8 data bits, no parity, 1 stop bit, no flow control.
4. Click **Connect**, then press **Enter** to wake the console.

Other things you can do:

- **Save as Host…** keeps this port and speed as a saved host.
- **Session > Send Break (serial)**, or right-click > **Send Break**, sends a break signal, for example for ROMMON or password recovery.
- **Which COM port?** Device Manager > Ports (COM & LPT) lists it. BetterTerm also shows the adapter's maker next to each port.
- **No ports listed?** Plug the adapter in and click **Refresh**. Some adapters, such as Prolific or FTDI, need a driver from their maker.
- **"Could not open …"** usually means another program (PuTTY, SecureCRT) has the port open.

---

## 11. Saved passwords

When you tick **Save password** on an SSH or Telnet host and enter the password:

- **How it's kept:** encrypted with your Windows account (Windows DPAPI), in a separate file. It is never stored as plain text, and other Windows users can't read it.
- **When it's typed:** BetterTerm types it for you once per connection, when the device shows a `Password:` prompt within the first 2 minutes.
- **Key passphrases** are never typed for you.
- **If the saved password is wrong,** the device asks again and you type it yourself. Edit the host to fix the saved one.
- **Leaving the field blank** while editing keeps the saved password.
- **Removing it:** unticking the box, or deleting the host, removes the saved password.

If you use SSH keys, you don't need a saved password.

---

## 12. Moving from SecureCRT or ~/.ssh/config

### SecureCRT

If SecureCRT is installed, the Sessions sidebar shows **Import SecureCRT Sessions**. It's also under **More > Import from SecureCRT** and the **File** menu.

What comes across, into a **SecureCRT** folder:

- session names and your folder structure
- host names, usernames and ports
- protocol (SSH, Telnet or Serial, with COM port and baud rate)
- the "log on connect" setting

SecureCRT itself is not changed. Running the import again only adds sessions that are new.

**Passwords are not copied,** because SecureCRT locks them with its own passphrase. Edit a host and tick **Save password** where you want one.

**Keyword colors:** Settings > Highlighting > **Import SecureCRT Keywords…** brings your SecureCRT keyword lists across.

### ~/.ssh/config

**File > Import Hosts from ~/.ssh/config** adds each named `Host` entry in `%USERPROFILE%\.ssh\config` to an **SSH Config** folder.

- Wildcard entries are skipped.
- These hosts connect with `ssh <alias>`, so everything in your ssh config still applies (jump hosts, keys, users).

### From BetterTerm for Mac

Copy `library.json` from `~/Library/Application Support/BetterTerm` on the Mac to `%APPDATA%\BetterTerm` on the PC, before you start BetterTerm for the first time (or quit it first). Your hosts, folders, snippets and settings come across. Saved passwords don't; tick **Save password** again where you want one.

---

## 13. Look and feel

- **Themes:** click **Theme** in the toolbar, or Settings > Appearance. There are 12, light and dark.
- **Match the window to the theme** colors the sidebar, tabs and toolbar to go with the terminal.
- **Folder color:** the default color for folders in the sidebar.
- **Font and size:** Settings > Appearance. The default is Cascadia Mono, 14 pt. **Ctrl+=**, **Ctrl+-** and **Ctrl+0** change the size.
- **Cursor:** block, bar or underline, blinking or not.

### Keyword highlighting

BetterTerm colors useful words in device output:

- IP and MAC addresses and interface names
- `up`, `connected`, `forwarding` in green
- `down`, `notconnect`, `err-disabled`, errors and CRC in red
- syslog messages like `%LINK-3-UPDOWN`

Settings > Highlighting lets you turn it off, change the color of each rule, add your own words or patterns, or reset to the built-in rules. Output that the device already colors, and full-screen programs, are left alone.

---

## 14. Settings reference

Open with **Ctrl+,** or the **Settings** button.

| Tab | Setting | What it does |
| --- | --- | --- |
| Appearance | Theme, Match the window, Folder color | Colors |
| Appearance | Font, Size, Cursor | Terminal text |
| General | Scrollback | How many lines each terminal keeps |
| General | Copy text as soon as it is selected | PuTTY-style copy |
| General | Right-click pastes | PuTTY-style paste. Off: right-click shows a menu |
| General | Ask before closing a connected session | Protects live sessions |
| Logging | Log every session automatically | Logs everything |
| Logging | Log folder | Where logs go |
| Highlighting | Color keywords in terminal output | Keyword colors on or off, and the rules |

---

## 15. Keyboard shortcuts

Most shortcuts use **Ctrl+Shift**, so plain Ctrl keys still reach the device (Ctrl-C, Ctrl-Z, Ctrl-A and so on).

| Action | Shortcut |
| --- | --- |
| New local shell tab | Ctrl+Shift+T |
| Quick connect | Ctrl+Shift+Q |
| Serial console | Ctrl+Shift+O |
| New saved host | Ctrl+Shift+N |
| Split right / split down | Ctrl+Shift+D / Ctrl+Shift+E |
| Close pane / close tab | Ctrl+Shift+W / Ctrl+F4 |
| Next / previous tab | Ctrl+Tab / Ctrl+Shift+Tab |
| Reconnect | Ctrl+Shift+R |
| Start / stop logging | Ctrl+Shift+L |
| Broadcast to this tab | Ctrl+Shift+B |
| Clear scrollback | Ctrl+Shift+K |
| Find | Ctrl+Shift+F |
| Copy / paste | Ctrl+C (with a selection) or Ctrl+Shift+C / Ctrl+V or Ctrl+Shift+V |
| Show / hide sidebar | Ctrl+Shift+S |
| Snippets | Ctrl+Shift+P |
| Bigger / smaller / normal text | Ctrl+= / Ctrl+- / Ctrl+0 |
| Settings | Ctrl+, |
| Help guide | F1 |

**Help > Keyboard Shortcuts** shows this list in the app.

---

## 16. Troubleshooting

**"Windows protected your PC" when installing.** The installer isn't code-signed. Click **More info**, then **Run anyway**.

**SSH says ssh.exe can't be found.** Install the OpenSSH client: Settings > System > Optional features > Add a feature > **OpenSSH Client**. Or in an admin PowerShell: `Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0`.

**"no matching key exchange method" or "no matching host key type".** The device is old. BetterTerm should turn on **Older device** and retry by itself. If it doesn't, tick it in the host editor.

**"REMOTE HOST IDENTIFICATION HAS CHANGED".** The device's key changed (new hardware or a reload with a new key). If you expected that, run `ssh-keygen -R <address>` in a local tab and connect again.

**The saved password isn't typed.** It's only typed at a prompt ending in `Password:` within 2 minutes of connecting. Check that **Save password** is ticked on the host, and edit the host to enter it again.

**Keys like Ctrl+Shift+C don't reach the device.** They're BetterTerm shortcuts. Plain Ctrl keys (Ctrl-C, Ctrl-Z, Ctrl-A, Ctrl-E, Ctrl-R) always go to the device.

**The serial port won't open.** Close PuTTY, SecureCRT or anything else using it, unplug and replug the adapter, and click **Refresh**.

**Text looks wrong in full-screen programs (vim, top).** Keyword colors are skipped in full-screen programs. If the layout is off, resize the window once so the device gets the new size.

---

## 17. Where your data is kept

| What | Where |
| --- | --- |
| Hosts, folders, snippets, settings | `%APPDATA%\BetterTerm\library.json` |
| Saved passwords (encrypted) | `%APPDATA%\BetterTerm\passwords.json` |
| Session logs | `Documents\BetterTerm Logs` (or the folder you chose) |
| ssh keys and known hosts | `%USERPROFILE%\.ssh` (shared with Windows' ssh) |
| The app | `%LOCALAPPDATA%\Programs\BetterTerm` |

To back up your hosts, copy `library.json`. BetterTerm never sends your hosts or passwords anywhere. The only thing it fetches from the internet is the update check on GitHub.
