# Release the app

## Once

1. The app trusts updates that were signed with one key. The public half is in `apps/desktop/src-tauri/tauri.conf.json`. The private half was made on the computer of the owner, in `~/.tauri/mindroads-update.key`.
2. Keep a copy of that file in a safe place, such as a password manager. **Without it, installed apps can never be updated again.** Whoever has it can sign an update, so it never goes into the repository, a chat or a mail.
3. Give it to GitHub as the secret `TAURI_SIGNING_PRIVATE_KEY`: `gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/mindroads-update.key`. The key has no password, so the second secret in the workflow stays empty.

## Every version

1. Raise `version` in `apps/desktop/src-tauri/Cargo.toml` and run `cargo check` there. Write in `apps/desktop/whats-new.txt` what is new, in plain words: the app shows this text. Merge both to `main`.
2. Put a tag with the same number on `main`: `git tag v0.1.0 && git push origin v0.1.0`.
3. GitHub builds the installers for Windows, macOS and Linux, one after the other, and makes a **draft**. Nobody gets it yet.
4. Try the installer from the draft. Then press Publish. Installed apps find it when they start, or within six hours.

A version that is bad cannot be called back. Publish a higher one.

## What people see for now

The installers have no certificate from Microsoft or Apple. Windows warns about an unknown publisher, and macOS asks for a yes in its privacy settings. See the record [0031](../decisions/0031-updates-of-the-app.md).
