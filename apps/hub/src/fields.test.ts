import { Step } from "@mindroads/format";
import { expect, it } from "vitest";
import { examples } from "../../desktop/src/examples/index.ts";
import { fieldsOf, withTexts } from "./fields.ts";

const steps = async () =>
  (await Promise.all(Object.values(examples).map((make) => make()))).flatMap((c) =>
    Object.values(c.steps),
  );
it("changes one text and nothing else, in every example lesson", async () => {
  for (const step of await steps()) {
    const fields = fieldsOf(step);
    expect(new Set(fields.map((f) => f.key)).size).toBe(fields.length);
    expect(withTexts(step, () => undefined)).toEqual(step);
    const last = fields.at(-1)!;
    const changed = withTexts(step, (key) => (key === last.key ? "Something\r\nelse" : undefined));
    expect(Step.safeParse(changed).success).toBe(true);
    const after = fieldsOf(changed);
    expect(after.at(-1)?.text).toBe("Something\nelse");
    expect(after.slice(0, -1)).toEqual(fields.slice(0, -1));
  }
});
