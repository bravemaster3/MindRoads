# 0031: Updates of the app

Date: 2026-12-31. Status: accepted by the owner, who asked for updates that come by themselves.

- The app looks for a new version when it starts and every six hours, downloads it, and shows "New version" at the top. It is put in place only after a press, because that closes the app. A lesson that is being written begins again afterwards.
- It asks GitHub, where the installers are. GitHub sees the address of the connection. This is written next to the switch that turns it off. It is on at first, because an old app with a known hole is the larger risk.
- `tauri-plugin-updater` does the work, only from Rust, so the page gets no new permission. Every file must be signed with our own key, and the signature must name the version that was announced. An old release cannot be offered as a new one.
- The key signs only in the release workflow. The normal build needs no key (`tauri.release.conf.json` is added there).
- A release is a draft until the owner publishes it. See [the guide](../guides/release-the-app.md).
- The version is written in one place, `Cargo.toml`.

**Tried on Windows** with a separate test app, from 0.1.0 to 0.1.1: a file signed with another key was refused, an old file under a new number was refused, ours was installed and the app opened again.

**Not tried:** macOS and Linux, and the release workflow itself. On Windows the installer closes every Mindroads program, also the one that an open Claude Code or Codex window uses. That window has to connect again after an update.
