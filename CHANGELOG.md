# Changelog

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.8.1] - 2026-12-26

### Added

- **Toggleable Santa Hat gift card (`hatCardEnabled`)**: preserves the official slide-out surprise card above the composer when clicking the Santa Hat — with the exact 460 ms card reveal, synchronized 680 ms hop arc onto the card's corner, light/dark adaptive styling, Escape-key close, repeatable celebration phase (`慶祝一下` → 8-emoji burst + 22-flake snow burst → auto-collapse), and one-click hide hat button.
- Exposed as an independent toggle in **Settings → 互動 / 共存 (`點擊聖誕帽展開彩蛋卡`)**, in the quick context menu, and in the hardened preset JSON allowlist (35 fields). When switched off, clicking the hat performs an in-place hop and party burst without opening the card.

## [1.8.0] - 2026-12-25

Official 2026 Santa Hat archive, WAAPI interactive hat animations, and independent per-layer yield.

### Added

- **Official Seasonal Archive — 2026 Santa Hat (`santa-hat`)**: archived alongside `winter-frost` in the Official Archive section (while keeping the reserved future-holiday slot below).
- **Clean-room plush vector Santa Hat layer (`HolidayHatOverlay`)**: zero external images, zero `innerHTML`, zero idle animation frames. Perches on the composer corner with WAAPI hover wiggle (`550 ms`), squash-and-stretch hop arc (`680 ms`), and repeatable 8-emoji party bursts (`🎁🎄🎉❄️✨`) without disappearing after one celebration.
- **Customization & hardened preset fields**: `hatEnabled`, `hatPosition` (`left` / `right`), `hatScale` (`0.6`–`1.5`), `hatPartyBurst`, and `hatColorMode` (`classic` crimson felt or `theme` live dyeing from the active theme/gradient), exposed in the Level-2 settings drawer, live preview (`派對` button), quick context menu, and dual-validated preset JSON codec.
- **Independent per-layer yield (`nativeBehavior: "yield"`)**: native frost/snow overlays and the native `[data-testid="holiday-hat-button"]` are detected independently, so dismissing the official hat brings back the plugin hat immediately without doubling the native frost layer; switching to `replace` hides the native hat cleanly as well.

## [1.7.0] - 2026-12-24

Reliability, security and rendering-cost release. Config files and preset files from 1.6.0 keep working.

### Behaviour changes to know about

- **CDP ports.** The daemon only uses ports that belong to Antigravity (`DevToolsActivePort`, `argv.json`, or an explicit `--port` / `AG_HOLIDAY_FROST_CDP_PORT`). It no longer tries 9222 and 9223 on its own; opt in with `--allow-default-port` or `AG_HOLIDAY_FROST_ALLOW_DEFAULT_PORT=1`.
- **Presets** no longer contain or override `respectReducedMotion`, `targetScope` and `surfaceMode`. Older presets still import; those three fields are reported as ignored.
- Importing a preset with a custom look and no `nativeBehavior` switches to `replace`, so the look is not hidden behind the official effect.

### Security

- Page URLs are parsed and must be on exactly `127.0.0.1`, `localhost` or `[::1]`, or use `vscode-file:`. Look-alike hosts such as `localhost.example.com` and `file://` pages are refused. A page must also identify itself as the Antigravity UI before it gets the save and update bindings, and loses them when it navigates away.
- Studio answers only requests addressed to a loopback name, refuses writes from foreign origins, cannot be framed when standalone, and no longer exposes the absolute config path.
- Text from an imported preset can no longer put long, misleading or invisible characters into the import notice.

### Fixed: effect in the app

- The effect takes over when the official one disappears (January 2) without a restart, and steps aside when it returns.
- The effect survives a window reload, with the current settings instead of those from when the daemon attached.
- The snow ridge follows the context usage ring of app 2.43.0. It used to read the "Add Context" button, and could be fooled by a percentage in your draft.
- The ridge sits on the 5 px frame of the stock theme, like the official one, and moves when a theme changes the frame.
- The collapsed floating composer pill is no longer decorated.
- Falling flakes no longer vanish while a slider is dragged, and fade smoothly (16 opacity levels instead of 4).
- The operating system's "reduce motion" setting is followed live.
- Frost comes back after a lost canvas context.

### Fixed: settings tab

- Works in narrow windows (below 640 px), where the panel used to be placed inside the menu button.
- Choosing a result in the app's settings search shows that page instead of leaving it behind the plugin's panel; the plugin's entry no longer ends up inside "Provide Feedback" during a search.
- Keyboard focus stays on the control you change, and all controls have names and states for screen readers.
- Picking a colour updates the switches and the theme card at once.
- The version row tells load time and hot-reload time apart.

### Fixed: config file

- A damaged `holiday-frost.json` is copied to `holiday-frost.json.corrupt-<time>.bak` before a save replaces it, and is no longer pushed to the app as defaults.
- If the file cannot be read, a save fails and leaves it alone instead of replacing it with defaults.
- On Windows, a save no longer fails because another program has the file open for a moment, and failed saves leave no `.tmp` files.
- An older copy of the plugin that shares the file no longer deletes settings added by a newer one (from this version on).
- Empty or non-numeric values fall back to the default instead of the lowest allowed value.

### Fixed: daemon and updates

- Every running Antigravity (stable and Insiders side by side) gets the overlay.
- The daemon no longer stops attaching for good after a truncated reply from the debugging port. Failed injections are recorded and retried with growing pauses.
- A second daemon no longer takes over the pid file of the first one. When it cannot tell whether the recorded process is a daemon, for example because the query times out on a busy computer, it waits and asks again. After an update the daemon restarts with its original options.
- Settings are no longer lost when the config file is locked while the daemon starts, when a waiting daemon takes over from another one, or when the app refuses the save channel once. A save that cannot be written is reported by `npm run status` and tried again, unless the setting was changed elsewhere in the meantime.
- A change made right before a window reloads or closes is saved.
- A hot reload requested during another one, or one that did not reach a window, is no longer lost.
- The updater ignores untracked files such as `package-lock.json`, reports a diverged checkout or a failed comparison instead of "up to date", never asks for credentials, and runs one request at a time.
- An update that stops half-way, for example because another program holds a file open, is taken back. It used to leave a mix of two versions that also blocked every later update.
- An update never overwrites a file of yours that git ignores.
- The result of a failed update, and the hint that a manual restart is due, stay visible in the settings tab. A reload in the middle of the update used to remove them.
- When local edits prevent an update, the check says so.

### Fixed: installer

- On Windows the background daemon never started when the user name, project folder or Node folder contained non-ASCII characters. Run `npm run install:plugin` again to repair an existing installation.
- The optional Studio installed with `install:with-sidecar` could not start because a file was missing from the copy. Run the command again to repair it.
- Autostart files on macOS and Linux are valid for paths with characters such as `&`, `<`, `%` or `$`.
- Install stops with exit code 1 and names the process when the old daemon may still be running, instead of starting a second one next to it.
- Install and uninstall no longer delete a git checkout or another plugin in the plugin folder, and no longer stop an unrelated program that has reused the daemon's old process ID.

### Fixed: Studio, userscript and demo

- Studio saves only the setting you change, so changes made meanwhile in the settings tab are no longer reverted. It picks up outside changes when it regains focus.
- Picking a theme in Studio, in the demo or with the userscript's button brings its corner style as well.
- A Studio started with `--with-cdp` in a terminal says when an update needs a manual restart.
- Enter that confirms a Zhuyin, Pinyin or Japanese candidate no longer sends the preview text.
- Userscript: the floating button appears only where a chat composer was found; effects survive the page replacing its editor; unrelated form fields are left alone; a second copy replaces the first.

### Added

- The daemon writes `holiday-frost-status.json` next to the config file on state changes, and `npm run status` shows it: windows, app version, port, running build, last error. A dead daemon's report is marked as stale.
- "Typing puffs" and "submit burst" have a switch each. The single switch only controlled the first.
- `install` exits with code 1 and an explanation when Node.js is too old or the daemon did not start.

### Performance

Counted with a fake clock and a counting canvas, 1.6.0 → 1.7.0:

- Frost repaints per full grow-in: 316 → 163 at 60 Hz, 759 → 191 at 144 Hz, 1264 → 207 at 240 Hz. The cost of one repaint is unchanged.
- Composer text reads for 20 keystrokes: 60 → 20.
- Animation frames for a text change in an unfocused window: 100 → 0.
- Frost repaints while dragging the snowpack slider ten steps: 10 → 0.
- Settings saves are sent at most once per 200 ms while a control is being dragged.

### Known limits

- The new settings-tab layout, the host check and the re-injection after a reload were tested against the structure of app 2.43.0, not yet in the running app.

## [1.6.0] - 2026-12-17

Batched snow rendering, pause while unfocused, file watching instead of polling. First tagged release; for earlier versions (1.0.0 to 1.5.0, 2026-12-16 and 2026-12-17) see the commit history.

[1.8.1]: https://github.com/Superboy234/antigravity-holiday-frost/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/Superboy234/antigravity-holiday-frost/compare/v1.6.0...v1.8.0
[1.7.0]: https://github.com/Superboy234/antigravity-holiday-frost/compare/v1.6.0...471302d
[1.6.0]: https://github.com/Superboy234/antigravity-holiday-frost/releases/tag/v1.6.0
