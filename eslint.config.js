import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["**/dist/", "node_modules/", "**/.wrangler/"] },
  js.configs.recommended,
  {
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      eqeqeq: "error",
    },
  },
  {
    files: ["worker/**/*.js"],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  {
    files: ["tests/**/*.js", "scripts/**/*.js", "*.js"],
    languageOptions: { globals: { ...globals.node } },
  },
];
