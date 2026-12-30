import { betterAuth, type BetterAuthOptions } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { magicLink } from "better-auth/plugins";
import type { Settings } from "./config.ts";
import type { Database } from "./db.ts";
import { githubPerson } from "./github.ts";
import { forgetName } from "./sharing.ts";

/** Sends the link that signs somebody in. */
export type SendLink = (to: string, link: string) => Promise<void>;
export const LINK_MINUTES = 15;

export const openAccounts = (settings: Settings, db: Database, send?: SendLink) => {
  const provider = (clientId?: string, clientSecret?: string) =>
    clientId && clientSecret ? { clientId, clientSecret } : null;
  const google = provider(settings.GOOGLE_CLIENT_ID, settings.GOOGLE_CLIENT_SECRET);
  const github = provider(settings.GITHUB_CLIENT_ID, settings.GITHUB_CLIENT_SECRET);
  const options = {
    appName: "Mindroads",
    baseURL: settings.HUB_URL,
    secret: settings.SESSION_SECRET,
    database: db,
    trustedOrigins: [settings.HUB_URL],
    telemetry: { enabled: false },
    socialProviders: {
      ...(google ? { google } : {}),
      ...(github
        ? {
            github: {
              ...github,
              getUserInfo: ({ accessToken }: { accessToken?: string | undefined }) =>
                accessToken ? githubPerson(accessToken) : Promise.resolve(null),
            },
          }
        : {}),
    },
    // They would open the account at Google or GitHub, and the hub never uses them.
    account: { encryptOAuthTokens: true },
    user: {
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => void (await forgetName(db, user.id)),
      },
    },
    // In the database, because a restart must not open the door again.
    rateLimit: { enabled: true, storage: "database" },
    advanced: {
      // server.ts writes this header itself, so a visitor cannot choose it.
      ipAddress: { ipAddressHeaders: ["x-client-address"] },
      useSecureCookies: settings.HUB_URL.startsWith("https:"),
    },
    plugins: send
      ? [
          magicLink({
            expiresIn: LINK_MINUTES * 60,
            storeToken: "hashed",
            // To a page with a button. Mail programs open links to check them, and would use it up.
            sendMagicLink: ({ email, token, url }) => {
              const next = new URL(url).searchParams.get("callbackURL") ?? "/account";
              const asked = new URLSearchParams({ token, next });
              return send(email, `${settings.HUB_URL}/sign-in/confirm?${asked}`);
            },
          }),
        ]
      : [],
  } satisfies BetterAuthOptions;
  return {
    auth: betterAuth(options),
    methods: { email: Boolean(send), google: google !== null, github: github !== null },
    migrate: async () => (await getMigrations(options)).runMigrations(),
  };
};
export type Accounts = ReturnType<typeof openAccounts>;
