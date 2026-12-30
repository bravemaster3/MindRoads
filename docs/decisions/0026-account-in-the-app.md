# 0026: An account in the app, and private copies online

Date: 2026-12-30. State: accepted, asked for by the owner. Replaces the part of [0024](0024-learning-together.md) that says the app never holds a key.

**Why.** The Share button asked for the address of a website, and signing in happened only in the browser, after sharing. The owner wants to see the same roadmaps online as in the app, private until they are shared.

**Address.** The app knows the hub for everybody (`HUB_ADDRESS` in `packages/i18n/src/app.ts`). A build can name another with `VITE_HUB_URL`, and a person can on the account page.

**Signing in.** The app asks the hub for a short code and opens the browser. There the person signs in as always, compares the code and says yes. Only then the hub gives the app a key, once, within ten minutes. This is the way that televisions use (RFC 8628). It needs no address that leads back into the app. Better Auth has a plugin for it, but its key would be a full session. Ours can do three things only: say who it is, put a private copy online, and sign out. It cannot make anything public, read what is online, or change the account.

**The key** lives in the key store of the system (Windows Credential Manager, macOS Keychain, Secret Service on Linux) through `keyring-core`. The page never sees it. There is one for each hub address. The hub keeps only its hash, and the person can disconnect a computer on the account page.

**Private copies** stand in their own table, `kept`. Search, lists and cards of others never read it, so a mistake there cannot show them. Three steps, each a choice of the person in the browser: only me, people with the link, everybody. The link has 128 random bits, is not for search engines, and closing it makes a new address. Sharing with everybody goes through the same page as before, with the same questions.

**Keeping them online** begins only after a yes in the app. Then roadmaps that this person made or opened follow after five quiet seconds, and not while a lesson of them is being written. The examples stay out. Progress, answers and notes never go: `account.ts` may not import them. It goes one way, from the app to the hub.

**Limits.** 60 private roadmaps for each person. They count for the disk and the backup of the server. Removing one in the app does not remove the copy online. Changing on the phone, and progress that follows from one device to another, are not there.
