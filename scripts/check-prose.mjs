/** Hard rule 11: no em or en dashes in documentation or source text. SPEC.md is the owner's. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(md|json|tsx?|m?js|rs|html|css|ya?ml)$/.test(f))
  .filter((f) => !["SPEC.md", "pnpm-lock.yaml"].includes(f) && !f.includes("/gen/"));
let bad = 0;
for (const file of files)
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (/[\u2013\u2014]/.test(line)) {
        console.error(`${file}:${i + 1} has a long dash`);
        bad += 1;
      }
    });
console.log(`${files.length} files checked, ${bad} problems`);
process.exit(bad ? 1 : 0);
