import { expect, it } from "vitest";
import { patient } from "./patient.ts";

const page = { url: "u", contentType: "text/html", body: "", fetchedAt: "" };
const run = async (answers: string[]) => {
  const waited: number[] = [];
  let asked = 0;
  const fetcher = patient(
    {
      fetchPage: () => {
        const problem = answers[asked++];
        // The desktop core rejects with plain text.
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        return problem ? Promise.reject(problem) : Promise.resolve(page);
      },
    },
    (seconds) => {
      waited.push(seconds);
      return Promise.resolve();
    },
  );
  const ok = await fetcher.fetchPage("u").then(
    () => true,
    () => false,
  );
  return { ok, waited, asked };
};

it("waits as long as the site asks", async () => {
  const busy = "the page answered with status 429, wait 12";
  expect(await run([busy, "the page answered with status 503"])).toEqual({
    ok: true,
    waited: [12, 10],
    asked: 3,
  });
});
it("gives up after three tries, after a long pause and on other problems", async () => {
  const busy = "the page answered with status 429, wait 1";
  expect(await run([busy, busy, busy, busy])).toMatchObject({ ok: false, asked: 3 });
  expect(await run(["status 429, wait 1500"])).toMatchObject({ ok: false, asked: 1 });
  expect(await run(["the page answered with status 404"])).toMatchObject({ ok: false, asked: 1 });
});
