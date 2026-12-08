# BetterTerm for Windows

An SSH, Telnet and serial console terminal for network engineers, on Windows 10 and 11. It's the Windows version of [BetterTerm for Mac](https://github.com/andymerritt07/betterterm).

- Tabs and split panes in one window, with saved hosts in a sidebar of folders
- SSH (uses Windows' built-in OpenSSH), Telnet, serial console (COM ports) and a local PowerShell tab
- Older switches and controllers just work: BetterTerm turns on legacy SSH algorithms when a device needs them
- Saved passwords, encrypted with your Windows account (never stored as plain text)
- One-click session logging, colored keywords (IP and MAC addresses, interfaces, up/down, errors)
- Ready-made snippets for Cisco switching, Catalyst 9000 and 9800 wireless controllers
- Broadcast typing to several sessions at once
- Imports your SecureCRT sessions and `~/.ssh/config`
- Updates itself

## Install

Open **PowerShell** and paste:

```powershell
irm https://raw.githubusercontent.com/andymerritt07/betterterm-windows/main/install.ps1 | iex
```

Or download `BetterTerm-Setup-<version>.exe` from [Releases](https://github.com/andymerritt07/betterterm-windows/releases/latest) and run it.

It installs for your Windows account only, so no admin rights are needed. The installer isn't code-signed. If Windows shows **"Windows protected your PC"**, click **More info → Run anyway**.

## Help

See the [BetterTerm Help Guide](GUIDE.md), or press **F1** in the app.

## Building it yourself

You need Node.js 22 or later.

```powershell
npm install
npm start          # run it
npm run dist       # build the installer into dist\
```

Releases are built by GitHub Actions on Windows: pushing a tag like `v1.0.1` builds the installer and publishes it as a release, and installed copies update from there.
