import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const widths = [360, 768, 1440];
const pages = ["map", "visuals", "writer", "job", "design"];
const shots = process.env["SHOTS"];

for (const theme of ["light", "dark"] as const)
  for (const width of widths)
    test(`every screen fits and is accessible, ${theme}, ${width} px`, async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (e) => problems.push(e.message));
      page.on("request", (r) => {
        if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) problems.push(r.url());
      });
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      for (const name of pages) {
        await page.goto(`/?lang=en&screen=${name}#${name}`);
        if (name === "map" && width >= 768)
          await expect(page.getByTestId("map-time"))
            .toContainText("Drawn in")
            .then(() => expect(page.locator(".react-flow__node:visible")).toHaveCount(100));
        if (name === "visuals")
          await expect(page.getByTestId("visuals-ready"))
            .toHaveText("18 of 18 drawn", {
              timeout: 30_000,
            })
            .then(() =>
              expect(
                page.locator('[data-visual="concept_map"] .react-flow__node:visible'),
              ).toHaveCount(3),
            )
            .then(async () =>
              // Every word stays inside its box, however long it is.
              expect(
                await page.locator(".mr-concept:visible").evaluateAll((boxes) =>
                  boxes
                    .filter((box) => {
                      const words = document.createRange();
                      words.selectNodeContents(box);
                      const [a, b] = [words.getBoundingClientRect(), box.getBoundingClientRect()];
                      return (
                        a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom
                      );
                    })
                    .map((box) => box.textContent),
                ),
              ).toEqual([]),
            );
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
        if (shots)
          await page.screenshot({
            path: `${shots}/${name}-${theme}-${width}.png`,
            fullPage: name !== "map",
          });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => `${name}: ${v.id} ${v.nodes[0]?.html.slice(0, 160)}`)).toEqual(
          [],
        );
      }
      expect(problems).toEqual([]);
    });

test("right to left and French", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/?lang=fr&dir=rtl#map");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vérification des fondations");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});
