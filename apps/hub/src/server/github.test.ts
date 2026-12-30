import { expect, it } from "vitest";
import { githubPerson, realEmail } from "./github.ts";

const mail = (email: string, primary = false, verified = true) => ({ email, primary, verified });
const hidden = "123+ada@users.noreply.github.com";

it("takes the address where the person reads mail", () => {
  expect(realEmail([mail("old@x.org"), mail("ada@x.org", true), mail(hidden)])).toBe("ada@x.org");
  expect(realEmail([mail(hidden, true), mail("ada@x.org")])).toBe("ada@x.org");
  expect(realEmail([mail("ada@x.org", true, false), mail(hidden)])).toBeNull();
});
it("ignores the public address of the profile", async () => {
  const ask = ((url: string) =>
    Promise.resolve(
      Response.json(
        url.includes("emails")
          ? [mail(hidden), mail("ada@x.org", true)]
          : { id: 1, login: "ada", name: null, email: hidden },
      ),
    )) as unknown as typeof fetch;
  expect((await githubPerson("t", ask))?.user).toMatchObject({ name: "ada", email: "ada@x.org" });
});
it("lets nobody in when GitHub does not answer", async () => {
  const ask = (() => Promise.resolve(new Response("", { status: 403 }))) as unknown as typeof fetch;
  expect(await githubPerson("t", ask)).toBeNull();
});
