// Weekly mutation testing (.github/workflows/mutation.yml): Stryker changes the Worker's code
// one small edit at a time and checks that a test fails each time.
export default {
  mutate: ["worker/src/**/*.js", "!worker/src/index.js", "!worker/src/store.js"],
  testRunner: "command",
  commandRunner: { command: "npm test" },
  coverageAnalysis: "off",
  // The command runner needs no TypeScript, and Stryker trips over TypeScript 7 configs.
  ignorePatterns: ["tsconfig.json", "dist", ".wrangler", "reports"],
  thresholds: { high: 90, low: 80, break: 80 },
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: "reports/mutation/mutation.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
};
