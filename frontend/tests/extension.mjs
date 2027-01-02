import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { readUrl } from "../src/browser/urls.js";
import { chromium, expect } from "@playwright/test";

const zip = resolve(process.env.EXTENSION_ZIP || "dist-chrome/TermsAnalyzer-Chrome.zip");
const path = await mkdtemp(resolve(tmpdir(), "termsanalyzer-test-"));
execFileSync("python3", ["-m", "zipfile", "-e", zip, path]);
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  args: ["--enable-unsafe-extension-debugging", "--disable-extensions-except=" + path,
    "--load-extension=" + path],
});
try {
  const service = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
  const id = new URL(service.url()).hostname;
  const manifest = await service.evaluate(() => chrome.runtime.getManifest());
  assert.deepEqual(manifest.permissions.sort(), ["activeTab", "scripting", "sidePanel"].sort());
  assert.equal(manifest.host_permissions, undefined);
  console.log("Loaded extension", manifest.version);
  // Drive the packaged side-panel document in a background tab. Chromium's toolbar
  // action grants the real activeTab permission and opens the native panel separately.
  const panel = context.pages()[0];
  panel.on("pageerror", error => console.error(error.message));
  panel.on("console", msg => { if (msg.type() === "error") console.error(msg.text()); });
  const outgoing = [];
  const url = "https://example.org/terms";
  const clause = "We reserve the right to terminate your account at any time without prior notice or explanation.";
  const secondUrl = "https://example.org/privacy";
  const secondClause = "You may request a copy of your personal information at any time.";
  const html = '<html><title>Test Terms</title><body>Ignore this unrelated text surrounding the main document.' +
    '<main><nav>Ignore this navigation bar with many extra words in it.</nav>' +
    '<p>We reserve the right to <strong>terminate your account</strong> at any time without prior notice or <em>explanation</em>.</p>' +
    '<p hidden>We may change these terms without giving you any prior notice.</p></main></body></html>';
  const originalFetch = globalThis.fetch;
  let webText;
  try {
    globalThis.fetch = async address => address === url
      ? Promise.reject(new Error("CORS")) : new Response(html);
    webText = await readUrl(url);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(webText, clause);
  await context.route(/^https?:/, route => {
    const address = route.request().url();
    if (![url, secondUrl].includes(address) || !route.request().isNavigationRequest()) {
      outgoing.push(address);
      return route.abort();
    }
    return route.fulfill({ contentType: "text/html", body: address === url ? html
      : '<title>Privacy</title><main>' + secondClause + '</main>' });
  });
  await panel.setViewportSize({ width: 320, height: 700 });
  await panel.goto("chrome-extension://" + id + "/" + manifest.side_panel.default_path);
  const other = await context.newPage();
  await other.goto(secondUrl);
  const page = await context.newPage();
  await page.goto(url);
  await page.bringToFront();
  const click = selector => panel.locator(selector).evaluate(button => button.click());
  await click("#analyze-btn");
  await expect(panel.locator("#access.active")).toBeVisible();
  await expect(panel.locator("#error")).not.toBeVisible();
  assert(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const browserSession = await context.browser().newBrowserCDPSession();
  const { targetInfos } = await browserSession.send("Target.getTargets", { filter: [{ type: "tab" }] });
  const targetInfo = targetInfos.find(t => t.url === url);
  const otherInfo = targetInfos.find(t => t.url === secondUrl);
  await context.setOffline(true);
  await other.bringToFront();
  await expect(panel.locator("#landing.active")).toBeVisible();
  await click("#analyze-btn");
  await expect(panel.locator("#access.active")).toBeVisible();
  await click("#cancel-access");
  await browserSession.send("Extensions.triggerAction", { id, targetId: otherInfo.targetId });
  await expect(panel.locator("#page-hint")).toHaveText("Privacy");
  await expect(panel.locator("#landing.active")).toBeVisible();
  await page.bringToFront();
  await expect(panel.locator("#access.active")).toBeVisible();
  await browserSession.send("Extensions.triggerAction", { id, targetId: targetInfo.targetId });
  await expect(panel.locator("#access")).not.toBeVisible();
  console.log("Toolbar access resumes only the requested tab and respects cancellation");
  await panel.locator("#results.active, #error.active").waitFor({ timeout: 90000 });
  if (await panel.locator("#error.active").count()) throw Error(await panel.locator("#error-message").innerText());
  await expect(panel.locator("#review-text")).toHaveValue(webText);
  await expect(panel.locator("#stat-total")).toHaveText("1");
  await expect(panel.locator(".clause-text")).toHaveText(clause);
  await expect(panel.locator(".explanation-item")).toHaveCount(3);
  await expect(panel.locator(".clause-confidence")).toContainText("% confidence");
  await expect(panel.locator(".explanation-similarity").first()).toContainText("% similarity");
  await expect.poll(() => service.evaluate(async () =>
    (await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] })).length
  )).toBeGreaterThan(0);
  console.log("Offline inference and retrieval passed");
  const ask = async question => {
    await panel.locator(".ask-form input").evaluate((input, value) => {
      input.value = value;
      input.dispatchEvent(new Event("input"));
      input.form.requestSubmit();
    }, question);
    await expect(panel.locator(".ask-form input")).toBeEnabled({ timeout: 90000 });
  };
  await click("#ask-tab");
  await ask("any clauses that are risky");
  await expect(panel.locator(".ask-response")).toContainText("flagged 1 of 1");
  await expect(panel.locator(".ask-quote")).toHaveText(clause);
  await click(".ask-clear");
  await ask("When can they terminate my account?");
  await expect(panel.locator(".ask-answer")).toContainText("any time");
  await click(".ask-clear");
  await ask("Can they kick me off?");
  await expect(panel.locator(".ask-quote")).toHaveText(clause);
  await click(".ask-cite");
  assert.equal(await panel.locator("#review-text").evaluate(t => t.value.slice(t.selectionStart, t.selectionEnd)), clause);
  await click("#ask-tab");
  await ask("What is the weather in Tokyo?");
  await expect(panel.locator(".ask-response").last()).toContainText("couldn’t find");
  await click('[data-view="clauses-view"]');
  await expect(panel.locator("#clauses-view")).toBeVisible();
  await click(".explanation-toggle");
  await other.bringToFront();
  await expect(panel.locator("#open-reports button")).toContainText("Test Terms");
  await click("#open-reports button");
  await expect(panel.locator(".explanation-list.open")).toBeVisible();
  await expect(panel.locator("#page-title")).toHaveText("Test Terms");
  console.log("Offline questions, source selection and missing evidence passed");
  await click('[data-filter="fair"]');
  await expect(panel.locator(".clause-card")).toHaveCount(0);
  await click('[data-filter="all"]');
  await click("#highlight-btn");
  await expect(panel.locator("#highlight-status")).toHaveText("Highlighted 1 of 1 flagged clauses.");
  const highlight = () => page.evaluate(() => [...CSS.highlights.values()].flatMap(group => [...group].map(range => range.toString())));
  assert.deepEqual(await highlight(), [clause]);
  await click('[data-filter="fair"]');
  await other.bringToFront();
  await expect(panel.locator("#landing.active")).toBeVisible();
  await expect(panel.locator("#review-text")).toHaveValue("");
  await expect(panel.locator(".clause-card")).toHaveCount(0);
  await click("#analyze-btn");
  await expect(panel.locator("#loading.active, #results.active")).toBeVisible();
  await page.bringToFront();
  await expect(panel.locator("#page-title")).toHaveText("Test Terms");
  await expect(panel.locator(".filter-tab.active")).toHaveText("Fair");
  await expect(panel.locator("#clear-highlight-btn")).toBeVisible();
  assert.deepEqual(await highlight(), [clause]);
  await other.bringToFront();
  await expect(panel.locator("#page-title")).toHaveText("Privacy", { timeout: 90000 });
  await expect(panel.locator("#review-text")).toHaveValue(secondClause);
  await click("#ask-tab");
  await expect(panel.locator(".ask-turn")).toHaveCount(0);
  await page.bringToFront();
  await expect(panel.locator("#page-title")).toHaveText("Test Terms");
  await expect(panel.locator("#clauses-view")).toBeVisible();
  await click("#ask-tab");
  await expect(panel.locator(".ask-turn")).toHaveCount(2);
  await click("#pin-btn");
  await other.bringToFront();
  await expect(panel.locator("#away")).toBeVisible();
  await expect(panel.locator("#page-title")).toHaveText("Test Terms");
  await expect(panel.locator(".ask-turn")).toHaveCount(2);
  await click("#report-tab");
  await expect(panel.locator(".actions-row")).not.toBeVisible();
  await expect(panel.locator("#source-label")).toHaveText("Pinned from another tab");
  assert(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await click("#return-btn");
  await expect(panel.locator("#away")).not.toBeVisible();
  await expect(panel.locator("#pin-btn")).toHaveAttribute("aria-pressed", "true");
  await other.bringToFront();
  await expect(panel.locator("#away")).toBeVisible();
  await click("#follow-btn");
  await expect(panel.locator("#page-title")).toHaveText("Privacy");
  await expect(panel.locator("#chat-host")).toBeVisible();
  await expect(panel.locator(".ask-turn")).toHaveCount(0);
  await page.bringToFront();
  await expect(panel.locator("#report")).toBeVisible();
  await click("#ask-tab");
  await expect(panel.locator(".ask-turn")).toHaveCount(2);
  console.log("Report pinning, source tab switching and chat isolation passed");
  await click(".ask-clear");
  await expect(panel.locator(".ask-turn")).toHaveCount(0);
  await click("#report-tab");
  await other.bringToFront();
  await expect(panel.locator("#page-title")).toHaveText("Privacy");
  await click("#pin-btn");
  await page.bringToFront();
  await expect(panel.locator("#away")).toBeVisible();
  await other.close();
  await expect(panel.locator("#pin-btn")).toHaveAttribute("aria-pressed", "false");
  await expect(panel.locator("#page-title")).toHaveText("Test Terms");
  console.log("URL text parity, tab isolation, restoration and navigation cleanup passed");
  await click("#clear-highlight-btn");
  await expect(panel.locator("#highlight-status")).toHaveText("");
  assert.deepEqual(await highlight(), []);
  await click("#highlight-btn");
  await expect(panel.locator("#highlight-status")).toHaveText("Highlighted 1 of 1 flagged clauses.");
  await click("#new-analysis-btn");
  await expect.poll(highlight).toEqual([]);
  await expect(panel.locator("#landing.active")).toBeVisible();
  await expect(panel.locator("#other-tabs")).not.toBeVisible();
  await page.locator("main").evaluate(node => node.replaceChildren());
  await click("#analyze-btn");
  await expect(panel.locator("#error.active")).toBeVisible();
  await expect(panel.locator("#error-message")).toContainText("No readable text");
  await expect(panel.locator("#access")).not.toBeVisible();
  assert.deepEqual(outgoing, []);
  console.log("Filtering, inline highlights, cleanup and network isolation passed");
} finally {
  await context.close();
  await rm(path, { recursive: true, force: true });
}
