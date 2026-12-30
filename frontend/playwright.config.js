import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.js",
  timeout: 120000,
  expect: { timeout: 60000 },
  workers: 1,
  use: { baseURL: process.env.DEMO_URL || "http://127.0.0.1:4173/TermsAnalyzer/" },
  projects: ["chromium", "firefox", "webkit"].map(browserName => ({ name: browserName, use: { browserName } })),
  webServer: process.env.DEMO_URL ? undefined : {
    command: "npm run preview -- --base=/TermsAnalyzer/ --host 127.0.0.1 --strictPort",
    url: "http://127.0.0.1:4173/TermsAnalyzer/",
    reuseExistingServer: !process.env.CI,
  },
});
