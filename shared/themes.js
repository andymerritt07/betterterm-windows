// Color themes, tab colors and default keyword-highlight rules.
// Shared by the main process (require) and the window (<script>), so it's plain UMD.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BTThemes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function rgb(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const v = parseInt(h, 16) || 0;
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function mix(a, b, t) {
    const x = rgb(a), y = rgb(b);
    const c = (i) => Math.round(x[i] + (y[i] - x[i]) * t).toString(16).padStart(2, '0');
    return ('#' + c(0) + c(1) + c(2)).toUpperCase();
  }

  const T = (id, name, isDark, background, foreground, cursor, selection, accent, orange, ansi) =>
    ({ id, name, isDark, background, foreground, cursor, selection, accent, orange, ansi });

  const themes = [
    T('midnight', 'Midnight', true, '#14161B', '#D7DAE0', '#4FC1FF', '#264F78', '#4FA3FF', '#F0A35E',
      ['#1E2127', '#E06C75', '#98C379', '#E5C07B', '#61AFEF', '#C678DD', '#56B6C2', '#ABB2BF',
       '#5C6370', '#FF7A85', '#B5E890', '#FFD68A', '#7CC4FF', '#DE93F2', '#6FD3E0', '#FFFFFF']),
    T('tokyo-night', 'Tokyo Night', true, '#1A1B26', '#C0CAF5', '#C0CAF5', '#33467C', '#7AA2F7', '#FF9E64',
      ['#15161E', '#F7768E', '#9ECE6A', '#E0AF68', '#7AA2F7', '#BB9AF7', '#7DCFFF', '#A9B1D6',
       '#414868', '#F7768E', '#9ECE6A', '#E0AF68', '#7AA2F7', '#BB9AF7', '#7DCFFF', '#C0CAF5']),
    T('catppuccin', 'Catppuccin Mocha', true, '#1E1E2E', '#CDD6F4', '#F5E0DC', '#45475A', '#CBA6F7', '#FAB387',
      ['#45475A', '#F38BA8', '#A6E3A1', '#F9E2AF', '#89B4FA', '#F5C2E7', '#94E2D5', '#BAC2DE',
       '#585B70', '#F38BA8', '#A6E3A1', '#F9E2AF', '#89B4FA', '#F5C2E7', '#94E2D5', '#A6ADC8']),
    T('dracula', 'Dracula', true, '#282A36', '#F8F8F2', '#F8F8F2', '#44475A', '#BD93F9', '#FFB86C',
      ['#21222C', '#FF5555', '#50FA7B', '#F1FA8C', '#BD93F9', '#FF79C6', '#8BE9FD', '#F8F8F2',
       '#6272A4', '#FF6E6E', '#69FF94', '#FFFFA5', '#D6ACFF', '#FF92DF', '#A4FFFF', '#FFFFFF']),
    T('one-dark', 'One Dark', true, '#282C34', '#ABB2BF', '#528BFF', '#3E4451', '#61AFEF', '#D19A66',
      ['#282C34', '#E06C75', '#98C379', '#E5C07B', '#61AFEF', '#C678DD', '#56B6C2', '#ABB2BF',
       '#5C6370', '#E06C75', '#98C379', '#E5C07B', '#61AFEF', '#C678DD', '#56B6C2', '#FFFFFF']),
    T('nord', 'Nord', true, '#2E3440', '#D8DEE9', '#D8DEE9', '#434C5E', '#88C0D0', '#D08770',
      ['#3B4252', '#BF616A', '#A3BE8C', '#EBCB8B', '#81A1C1', '#B48EAD', '#88C0D0', '#E5E9F0',
       '#4C566A', '#BF616A', '#A3BE8C', '#EBCB8B', '#81A1C1', '#B48EAD', '#8FBCBB', '#ECEFF4']),
    T('gruvbox', 'Gruvbox', true, '#282828', '#EBDBB2', '#EBDBB2', '#504945', '#FABD2F', '#FE8019',
      ['#282828', '#CC241D', '#98971A', '#D79921', '#458588', '#B16286', '#689D6A', '#A89984',
       '#928374', '#FB4934', '#B8BB26', '#FABD2F', '#83A598', '#D3869B', '#8EC07C', '#EBDBB2']),
    T('solarized-dark', 'Solarized Dark', true, '#002B36', '#93A1A1', '#93A1A1', '#0A4A5A', '#268BD2', '#CB4B16',
      ['#073642', '#DC322F', '#859900', '#B58900', '#268BD2', '#D33682', '#2AA198', '#EEE8D5',
       '#002B36', '#CB4B16', '#586E75', '#657B83', '#839496', '#6C71C4', '#93A1A1', '#FDF6E3']),
    T('phosphor', 'Phosphor Green', true, '#050A05', '#3BFF6F', '#3BFF6F', '#1A4D24', '#3BFF6F', '#FFB000',
      ['#0A140A', '#FF5F56', '#3BFF6F', '#E6E35A', '#4AA8FF', '#D17DFF', '#3FE0C5', '#B8FFC8',
       '#2F5F38', '#FF7A70', '#7DFF9C', '#FFF27A', '#7DC2FF', '#E2A3FF', '#7DFFE6', '#E6FFEC']),
    T('paper', 'Paper', false, '#FFFFFF', '#24292F', '#0A84FF', '#B4D5FE', '#0A84FF', '#C2510B',
      ['#24292F', '#C4213A', '#1A7F37', '#8A6100', '#0B5FD6', '#8A3FC7', '#0E7C86', '#8C959F',
       '#57606A', '#E5534B', '#2DA44E', '#BF8700', '#218BFF', '#A475F9', '#3192AA', '#D0D7DE']),
    T('solarized-light', 'Solarized Light', false, '#FDF6E3', '#586E75', '#586E75', '#EEE8D5', '#268BD2', '#CB4B16',
      ['#073642', '#DC322F', '#859900', '#B58900', '#268BD2', '#D33682', '#2AA198', '#EEE8D5',
       '#002B36', '#CB4B16', '#586E75', '#657B83', '#839496', '#6C71C4', '#93A1A1', '#FDF6E3']),
    T('sand', 'Sand', false, '#F7F3EA', '#3B3A36', '#B5532B', '#E3D9C3', '#B5532B', '#B5532B',
      ['#3B3A36', '#B83A2E', '#4E7A27', '#946C00', '#2D6CA8', '#9A4C8C', '#2B7F7A', '#A39E93',
       '#6E6A61', '#D4513F', '#5F9632', '#B38600', '#3D86C9', '#B661A6', '#369C95', '#E8E2D4']),
  ];

  const byId = (id) => themes.find((t) => t.id === id) || themes[0];

  // Highlight color names → this theme's hex color.
  function highlight(theme, name) {
    const base = theme.isDark && theme.id !== 'solarized-dark' ? 8 : 0;
    const a = theme.ansi;
    const red = a[base + 1], green = a[base + 2], yellow = a[base + 3];
    const blue = a[base + 4], magenta = a[base + 5], cyan = a[base + 6];
    switch (name) {
      case 'red': return red;
      case 'lightred': return mix(red, theme.foreground, theme.isDark ? 0.15 : 0);
      case 'orange': return theme.orange;
      case 'yellow': return yellow;
      case 'green': return green;
      case 'cyan': return cyan;
      case 'teal': return mix(cyan, green, 0.35);
      case 'lightblue': return mix(blue, cyan, 0.5);
      case 'blue': return blue;
      case 'pink': return magenta;
      case 'purple': return mix(blue, magenta, 0.55);
      case 'gray': return mix(theme.background, theme.foreground, 0.6);
      default: return null;
    }
  }

  const colorNames = [
    ['red', 'Red'], ['lightred', 'Light red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'],
    ['cyan', 'Cyan'], ['teal', 'Teal'], ['lightblue', 'Light blue'], ['blue', 'Blue'], ['pink', 'Pink'],
    ['purple', 'Purple'], ['gray', 'Gray'],
  ];

  function sgr(theme, name, bold) {
    const hex = highlight(theme, name);
    const c = hex ? rgb(hex) : null;
    const color = c ? `38;2;${c[0]};${c[1]};${c[2]}` : (/^\d+$/.test(name) ? `38;5;${name}` : '39');
    return `\x1b[${bold ? '1;' : ''}${color}m`;
  }

  const R = (name, pattern, color, bold = false, caseInsensitive = true) =>
    ({ name, pattern, color, bold, enabled: true, caseInsensitive });

  const defaultRules = () => [
    R('Cisco syslog critical (%...-0..3-)', String.raw`%[A-Z0-9_]+-[0-3]-[A-Z0-9_]+`, 'red', true, false),
    R('Cisco syslog warning (%...-4-)', String.raw`%[A-Z0-9_]+-4-[A-Z0-9_]+`, 'orange', true, false),
    R('Cisco syslog info (%...-5..7-)', String.raw`%[A-Z0-9_]+-[5-7]-[A-Z0-9_]+`, 'blue', false, false),
    R('Errors / failures', String.raw`\b(errors?|err-disabled|fail(ed|ure|s)?|denied|invalid|critical|fatal|unreachable|refused|rejected|timed? ?out|mismatch(ed)?|crc|collisions?|drops?|dropped|discards?|blocked|bad|not connected|notconnect|offline|unauthorized|incomplete)\b`, 'lightred', true),
    R('Down', String.raw`\b(down|disabled|inactive|shutdown|err-?disable|lost)\b`, 'lightred', true),
    R('Warnings', String.raw`\b(warn(ing)?s?|deprecated|degraded|flapping|retry|retries|alert|unknown|pending)\b`, 'yellow', true),
    R('Up / OK', String.raw`\b(up|connected|established|success(ful(ly)?)?|ok|online|active|enabled|forwarding|full|associated|authenticated|reachable|running|registered|joined)\b`, 'green', true),
    R('MAC addresses', String.raw`\b([0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}|([0-9a-f]{2}[:-]){5}[0-9a-f]{2})\b`, 'pink'),
    R('IPv6 addresses', String.raw`(?<![\w:])(([0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|([0-9a-f]{1,4}:){1,7}:|([0-9a-f]{1,4}:){1,6}:[0-9a-f]{1,4}(:[0-9a-f]{1,4}){0,5}|fe80::[0-9a-f:%\w]+)(\/\d{1,3})?(?![\w:])`, 'teal'),
    R('IPv4 addresses / prefixes', String.raw`\b((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)(\/\d{1,2})?\b`, 'cyan'),
    R('Interfaces', String.raw`\b(((Hundred|Forty|TwentyFive|Ten|Two|Five)?Gig(abit)?E(thernet)?|FastEthernet|Ethernet|Port-channel|Vlan|Loopback|Tunnel|mgmt|BDI|Wlan|Dot11Radio|AppGigabitEthernet)\s?\d+(\/\d+)*(\.\d+)?|(Hu|Fo|Twe|Te|Tw|Fi|Gi|Fa|Eth?|Po|Vl|Lo|Tu|Ap)\d+(\/\d+)+(\.\d+)?)\b`, 'lightblue'),
    R('VLAN IDs', String.raw`\bvlan\s?\d{1,4}\b`, 'lightblue'),
    R('Wireless (SSID/RSSI/SNR/channel)', String.raw`\b(ssid|bssid|rssi|snr|channel|wlan|ap\s?name|radio)\b`, 'purple'),
  ];

  const tabColors = {
    none: null, red: '#ED4D4D', orange: '#FA9433', yellow: '#F2CC40', green: '#4DC766',
    teal: '#33BFBF', blue: '#408CFA', purple: '#A873F2', pink: '#F573B3', gray: '#999999',
  };

  // Window chrome colors derived from the terminal theme.
  function chrome(theme) {
    const bg = theme.background, fg = theme.foreground, d = theme.isDark;
    return {
      bg, fg,
      chrome: mix(bg, fg, d ? 0.06 : 0.045),
      chromeDeep: mix(bg, d ? '#000000' : fg, d ? 0.18 : 0.07),
      divider: mix(bg, fg, 0.14),
      dim: mix(bg, fg, 0.55),
      hover: mix(bg, fg, d ? 0.1 : 0.07),
      accent: theme.accent,
      orange: theme.orange,
    };
  }

  return { themes, byId, highlight, colorNames, sgr, defaultRules, tabColors, chrome, mix, rgb };
});
