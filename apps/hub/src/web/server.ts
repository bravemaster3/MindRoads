import { redirect, type LoaderFunctionArgs } from "react-router";
import { interfaceLanguages } from "@mindroads/i18n";
import { hub } from "../server/context.ts";
import { ShareError, cleanName, profileOf, setName, type Profile } from "../server/sharing.ts";

type Asked = Pick<LoaderFunctionArgs, "request" | "context">;

export const personOf = async ({ request, context }: Asked) => {
  const { accounts, db, settings } = context.get(hub);
  const session = await accounts.auth.api.getSession({ headers: request.headers });
  if (!session) return null;
  const { id, email, emailVerified } = session.user;
  return {
    user: id,
    email,
    profile: await profileOf(db, id),
    moderates: emailVerified && settings.MODERATORS.includes(email.toLowerCase()),
  };
};
export const signedIn = async (asked: Asked) => {
  const person = await personOf(asked);
  if (!person) {
    const { pathname, search } = new URL(asked.request.url);
    const next = new URLSearchParams({ next: pathname + search });
    throw redirect(`/sign-in?${next}`) as unknown as Error;
  }
  return person;
};

/** Where to go after signing in. Only a page of the hub: another site could be a trap. */
export const nextOf = (request: Request): string => {
  const next = new URL(request.url).searchParams.get("next") ?? "";
  return /^\/(?![/\\])[^\s\\]*$/.test(next) ? next.slice(0, 500) : "/account";
};

/** The first time that somebody does something public, they choose the name for it. */
export const named = async (
  { context }: Pick<Asked, "context">,
  profile: Profile,
  form: FormData,
): Promise<Profile> => {
  if (profile.name) return profile;
  const name = cleanName(textOf(form, "name"));
  if (!name) throw new ShareError("no_name");
  await setName(context.get(hub).db, profile.id, name);
  return { ...profile, name };
};

/** Asks the accounts over their own door, so that their limits for each visitor count. */
export const askAccounts = async ({ request, context }: Asked, path: string, body: object) => {
  const { accounts, settings } = context.get(hub);
  const headers = new Headers({
    "content-type": "application/json",
    origin: new URL(settings.HUB_URL).origin,
  });
  for (const name of ["cookie", "x-client-address", "user-agent"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return accounts.auth.handler(
    new Request(`${settings.HUB_URL}/api/auth${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
};
export const cookiesOf = (response: Response) => {
  const headers = new Headers();
  for (const cookie of response.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return headers;
};

/** The first language of the browser that the hub speaks. `lang` in the address comes first. */
export const localeOf = (request: Request): string => {
  const wanted = [
    new URL(request.url).searchParams.get("lang"),
    /(?:^|;\s*)lang=([a-z]{2,3})(?:;|$)/.exec(request.headers.get("cookie") ?? "")?.[1],
    ...(request.headers.get("accept-language") ?? "")
      .split(",")
      .map((x) => x.split(";")[0]!.trim()),
  ];
  for (const tag of wanted) {
    const known = interfaceLanguages.find((l) => l === tag?.split("-")[0]?.toLowerCase());
    if (known) return known;
  }
  return "en";
};
export const textOf = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};
