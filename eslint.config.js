import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";
import ts from "typescript-eslint";
import allowed from "./scripts/boundaries.json" with { type: "json" };

/**
 * scripts/boundaries.json lists which workspace packages each package may import (SPEC 4.3 and
 * hard rules 3 to 5). scripts/boundaries.test.ts fails when a package is missing from it.
 */
const network = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"];
const tauri = { group: ["@tauri-apps/*"], message: "Go through @mindroads/host (SPEC 4.4)." };

const boundaries = Object.entries(allowed).map(([folder, names]) => ({
  files: [`${folder}/src/**/*.{ts,tsx}`],
  ignores: ["apps/desktop/src/host.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            regex: `^@mindroads/(?!(${["-", ...names].join("|")})(/|$))`,
            message: "This package may not depend on that one (see eslint.config.js).",
          },
          tauri,
        ],
      },
    ],
  },
}));

export default ts.config(
  {
    ignores: [
      "**/dist",
      "**/build",
      "**/.react-router",
      "**/target",
      "**/gen",
      "**/generated",
      "**/test-results",
      ".cache",
    ],
  },
  js.configs.recommended,
  ts.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: { allowDefaultProject: ["*.js", "scripts/*.mjs"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-eval": "error",
      "no-new-func": "error",
    },
  },
  { files: ["**/*.tsx"], ...hooks.configs.flat.recommended },
  ...boundaries,
  {
    files: ["packages/renderers/src/**", "packages/format/src/**", "packages/learning/src/**"],
    rules: { "no-restricted-globals": ["error", ...network] },
  },
  { files: ["**/*.{js,mjs}"], ...ts.configs.disableTypeChecked },
  prettier,
);
