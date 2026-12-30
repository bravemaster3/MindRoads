# 0023: The first part of the hub

Date: 2026-12-29. State: accepted, asked for by the owner.

**Decision.** `apps/hub` is one Node process: Hono in front, React Router for the pages, Better Auth for accounts, PostgreSQL for everything that can be searched, and a folder with one file for each shared object, named by its hash. Versions follow SPEC 9.2 and use no git.

**Choices that the spec left open**

- **Sharing goes through the file.** A person saves the roadmap in the app and chooses the file on the hub. The page shows what becomes public first. A button in the app needs a safe way to sign in from the app, and comes next.
- **The link in the mail opens a page with a button.** Mail programs open links to check them, which would use the link up. Links are stored as a hash and work once, for 15 minutes.
- **A profile is separate from the account.** Versions point at the profile. Deleting the account removes the address, the sign-ins and the name, and what was shared stays under its licence.
- **Who is the visitor.** The hub reads the list of addresses from its end and only as long as they are our own proxies. It then writes the result in a header of its own, so limits cannot be avoided by inventing an address.
- **Only our own scripts run**, by a content security policy with a fresh key for each page. All drawings were tried under it.
- **The image has no packages in it.** The build puts everything into its own files.
- **Tests and `pnpm hub` use PGlite**, a small PostgreSQL inside the process. The check of the deployment uses the real one.
- **No `pg-boss` and no `pgvector` search yet.** Nothing needs jobs so far, and search in meaning needs a model that is not chosen. The database image already has the extension.

**Changed the same day** by [0024](0024-learning-together.md): signing in, the button in the app, search and reports.

**Limits at that time.** Search finds words and words that look alike, in the language they were written in. A report is only stored: there is no page for moderators, so the owner reads the table `reports`.
