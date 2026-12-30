import type { GithubProfile } from "better-auth/social-providers";
import { z } from "zod";

const Emails = z.array(
  z.object({ email: z.string(), primary: z.boolean(), verified: z.boolean() }),
);
const Person = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullish(),
  avatar_url: z.string().optional(),
});

/** GitHub makes these up to hide the real one. Nobody reads mail that goes there. */
const NOWHERE = /@(users\.)?noreply\.github\.com$/i;
/** Where the person really reads mail: the main address, or another that GitHub has confirmed. */
export const realEmail = (emails: z.infer<typeof Emails>): string | null => {
  const real = emails.filter((e) => e.verified && !NOWHERE.test(e.email));
  return (real.find((e) => e.primary) ?? real[0])?.email ?? null;
};

/** Who signs in with GitHub. Nothing when there is no address that works. */
export const githubPerson = async (token: string, ask: typeof fetch = fetch) => {
  const get = async (path: string): Promise<unknown> => {
    const answer = await ask(`https://api.github.com${path}`, {
      headers: { authorization: `Bearer ${token}`, "user-agent": "mindroads-hub" },
      signal: AbortSignal.timeout(10_000),
    });
    return answer.ok ? answer.json() : null;
  };
  const [person, emails] = await Promise.all([
    get("/user").then((x) => Person.safeParse(x)),
    get("/user/emails?per_page=100").then((x) => Emails.safeParse(x)),
  ]);
  const email = emails.success ? realEmail(emails.data) : null;
  if (!person.success || !email) return null;
  const { data } = person;
  return {
    user: {
      name: data.name || data.login,
      email,
      emailVerified: true,
      ...(data.avatar_url ? { image: data.avatar_url } : {}),
    },
    // Only the number is read from it, to know the person the next time.
    data: data as unknown as GithubProfile,
  };
};
