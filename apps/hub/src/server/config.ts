import { z } from "zod";

const optional = z
  .string()
  .optional()
  .transform((x) => x || undefined);

/** Every setting of the hub. infra/.env.example explains them one by one. */
const Settings = z.object({
  /** The public address, for example https://roads.example.org. */
  HUB_URL: z.url({ protocol: /^https?$/ }).transform((x) => x.replace(/\/+$/, "")),
  DATABASE_URL: z.string().min(1),
  /** Where shared content is kept on disk. */
  CONTENT_DIR: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().min(0).max(65_535).default(3000),
  /** Addresses of the proxy in front, with commas. Only these may say who the visitor is. */
  TRUSTED_PROXIES: z
    .string()
    .default("")
    .transform((x) =>
      x
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean),
    ),
  /** Who runs this hub. Shown on the page about privacy, because the law asks for it. */
  CONTACT_NAME: z.string().min(1),
  CONTACT_EMAIL: z.email().or(z.literal("hub@localhost")),
  SMTP_URL: optional,
  MAIL_FROM: optional,
  /** The folder with the model for search in meaning. Without it, search goes by words. */
  MEANING_DIR: optional,
  /** Use that model. Off, because it takes 500 MB of memory and few roadmaps do not need it. */
  SEARCH_ACROSS_LANGUAGES: z
    .string()
    .default("")
    .transform((x) => x === "true"),
  DATABASE_CONNECTIONS: z.coerce.number().int().min(1).default(10),
  /** The service that sends the mails, for the page about privacy. */
  MAIL_SERVICE: optional,
  /** How many mails may go out in a day. Resend sends 100 for free. */
  MAIL_PER_DAY: z.coerce.number().int().min(1).default(90),
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  GITHUB_CLIENT_ID: optional,
  GITHUB_CLIENT_SECRET: optional,
  /** Also let people sign in with a link by mail. Off, because Google and GitHub are enough. */
  EMAIL_SIGN_IN: z
    .string()
    .default("")
    .transform((x) => x === "true"),
  /** The addresses of the people who look after reports, with commas. */
  MODERATORS: z
    .string()
    .default("")
    .transform((x) =>
      x
        .split(",")
        .map((p) => p.trim().toLowerCase())
        .filter(Boolean),
    ),
});
export type Settings = z.infer<typeof Settings>;

export const settingsFrom = (env: Record<string, string | undefined>): Settings => {
  const read = Settings.safeParse(env);
  if (!read.success)
    // Names only. The values may be secrets.
    throw new Error(
      `These settings are missing or wrong: ${[...new Set(read.error.issues.map((i) => i.path.join(".")))].join(", ")}`,
    );
  if (Boolean(read.data.SMTP_URL) !== Boolean(read.data.MAIL_FROM))
    throw new Error("SMTP_URL and MAIL_FROM belong together");
  for (const name of ["GOOGLE", "GITHUB"] as const)
    if (Boolean(read.data[`${name}_CLIENT_ID`]) !== Boolean(read.data[`${name}_CLIENT_SECRET`]))
      throw new Error(`${name}_CLIENT_ID and ${name}_CLIENT_SECRET belong together`);
  if (read.data.EMAIL_SIGN_IN && !read.data.SMTP_URL)
    throw new Error("EMAIL_SIGN_IN needs SMTP_URL and MAIL_FROM");
  if (!read.data.EMAIL_SIGN_IN && !read.data.GOOGLE_CLIENT_ID && !read.data.GITHUB_CLIENT_ID)
    throw new Error("Nobody could sign in: fill in the settings for Google or GitHub");
  return read.data;
};
