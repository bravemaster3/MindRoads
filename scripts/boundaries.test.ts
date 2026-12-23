import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import allowed from "./boundaries.json" with { type: "json" };

const folders = ["apps", "packages"].flatMap((root) =>
  readdirSync(root).map((n) => `${root}/${n}`),
);

it("every package has an import rule", () =>
  expect(Object.keys(allowed).sort()).toEqual(folders.sort()));

it.each(folders)("%s declares only packages it may import", (folder) => {
  const { dependencies = {} } = JSON.parse(readFileSync(`${folder}/package.json`, "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const own = Object.keys(dependencies)
    .filter((d) => d.startsWith("@mindroads/"))
    .map((d) => d.slice("@mindroads/".length));
  const rule: string[] = allowed[folder as keyof typeof allowed];
  expect(own.filter((name) => !rule.includes(name))).toEqual([]);
});
