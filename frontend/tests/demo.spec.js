import { test, expect } from "@playwright/test";
import { jsPDF } from "jspdf";

const clause = "We reserve the right to terminate your account at any time without prior notice or explanation.";
test.beforeEach(async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.goto("./", { waitUntil: "domcontentloaded" });
});

test("sample is immediately available without downloading models", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const models = [];
  page.on("request", request => { if (request.url().includes("/models/")) models.push(request.url()); });
  await page.getByText("View sample report").click();
  await expect(page.getByText("Analysis Results")).toBeVisible();
  await expect(page.locator("textarea")).toHaveValue(/terminate your account/);
  expect(models).toEqual([]);
});

test("live classification, retrieval, safe highlighting and PDF export", async ({ page }) => {
  await page.locator("textarea").fill(clause + " <img src=x onerror=alert(1)>");
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".results, .error-banner")).toContainText("Analysis Results");
  await page.getByRole("button", { name: "Document", exact: true }).click();
  await expect(page.locator(".highlight-box mark")).toContainText(clause);
  await expect(page.locator(".highlight-box img")).toHaveCount(0);
  await page.getByRole("button", { name: "Clauses", exact: true }).click();
  await expect(page.locator(".rag-item")).toHaveCount(3);
  await expect(page.locator(".conf-text")).toContainText("% model confidence");
  await expect(page.locator(".rag-match").first()).toContainText("% similarity");
  // A finished analysis must remain exportable if the browser loses its connection.
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Export" }).click();
  const pending = page.waitForEvent("download");
  await page.getByText("Download PDF Report").click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  expect(await file.failure()).toBeNull();
  await expect(page.getByRole("link", { name: "open the PDF" })).toHaveAttribute("href", /^blob:/);
  await expect(page.locator(".export-buttons [role=alert]")).toHaveCount(0);
});

test("analyze a text PDF", async ({ page }) => {
  const pdf = new jsPDF();
  pdf.setFontSize(10);
  pdf.text(clause, 10, 20);
  await page.getByText("Upload PDF").click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf.output("arraybuffer")),
  });
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".results, .error-banner")).toContainText("Analysis Results");
  await expect(page.locator(".kf-text")).toContainText(clause);
});

test("offer Paste Text if the reader is unavailable", async ({ page }) => {
  await page.route("https://example.org/terms", route => route.abort());
  await page.route("https://r.jina.ai/**", route => route.fulfill({
    status: 429, headers: { "access-control-allow-origin": "*" },
  }));
  await page.getByText("Enter URL").click();
  await page.locator('input[type="url"]').fill("https://example.org/terms");
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".error-banner")).toContainText("rate limit");
  await expect(page.getByRole("link", { name: "Open original page" })).toHaveAttribute("href", "https://example.org/terms");
  await page.getByText("Switch to Paste Text").click();
  await expect(page.locator("textarea")).toBeFocused();
  await expect(page.locator(".error-banner")).toHaveCount(0);
});

test("read an HTTPS page that explicitly allows cross-origin requests", async ({ page }) => {
  const requests = [];
  await page.route("https://r.jina.ai/**", route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.route("https://example.org/terms", route => route.fulfill({
    headers: { "access-control-allow-origin": "*" },
    contentType: "text/html",
    body: `<html><body><nav>Ignore this</nav><p>${clause}</p></body></html>`,
  }));
  await page.getByText("Enter URL").click();
  await page.locator('input[type="url"]').fill("https://example.org/terms");
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".kf-text")).toContainText(clause);
  expect(requests).toEqual([]);
});

test("disclose automatic fallback and import a blocked public page in one click", async ({ page }) => {
  const url = "https://openai.com/policies/row-terms-of-use/";
  const requests = [];
  await page.route(url, route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.route("https://r.jina.ai/**", route => {
    requests.push(route.request().url());
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "text/plain",
      body: `Title: Terms\n\nURL Source: ${url}\n\nMarkdown Content:\n**${clause}**`,
    });
  });
  await page.getByText("Enter URL").click();
  const input = page.locator('input[type="url"]');
  await input.fill(`[${url}](${url}#section)`);
  const disclosure = page.locator("#analysis-note");
  await expect(disclosure).toBeVisible();
  await expect(disclosure).toContainText("automatically send eligible URLs to Jina Reader");
  await expect(disclosure).toContainText("For private links, use Paste Text");
  expect(requests).toEqual([]);
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".kf-text")).toContainText(clause);
  expect(requests).toEqual([url, "https://r.jina.ai/" + url]);
  await input.fill("https://example.org/terms?token=private");
  await page.route("https://example.org/**", route => route.abort());
  await page.getByRole("button", { name: "Analyze Document" }).click();
  await expect(page.locator(".error-banner")).toContainText("Paste Text");
  expect(requests).toHaveLength(2);
});

test("reader HTML displays the exact policy text without page navigation or hidden clauses", async ({ page }) => {
  const url = "https://example.org/legal";
  await page.route(url, route => route.abort());
  await page.route("https://r.jina.ai/**", route => route.fulfill({
    headers: { "access-control-allow-origin": "*" },
    contentType: "text/plain",
    body: `<html><body>Ignore this unrelated sentence outside of the actual document.
      <main><aside>Ignore this sidebar.</aside><p>${clause.replace("explanation", "<b>explanation</b>")}</p>
      <p hidden>We may change these terms without giving you any prior notice.</p></main></body></html>`,
  }));
  await page.getByText("Enter URL").click();
  await page.locator('input[type="url"]').fill(url);
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".results .analysis-note")).toContainText("Jina Reader · HTML");
  await page.getByRole("button", { name: "Document", exact: true }).click();
  await expect(page.locator(".highlight-box")).toHaveText(clause);
});

test("ask about a document, follow a citation, and start a fresh private chat", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByText("View sample report").click();
  await page.getByRole("button", { name: "Ask AI" }).click();
  const question = page.getByLabel("Ask a question");
  const requests = [];
  page.on("request", r => {
    if (new URL(r.url()).origin !== new URL(page.url()).origin && !r.url().startsWith("blob:")) requests.push(r.url());
  });
  await question.fill("Can they close my account without warning?");
  await question.press("Enter");
  await expect(page.locator(".ask-quote").first()).toHaveText(clause);
  await expect(page.locator(".ask-meta").first()).toContainText("Clause 3");
  await page.locator(".ask-cite").first().click();
  await expect(page.locator(".source-match")).toHaveText(clause);
  await page.getByText("Back to chat").click();
  await question.fill("Can they sell my data? <img src=x>");
  await page.getByLabel("Send question").click();
  await expect(page.locator(".ask-response").last()).toContainText("couldn’t find");
  await expect(page.locator(".ask-turn")).toHaveCount(2);
  await expect(page.locator(".ask-log img")).toHaveCount(0);
  await page.getByText("Clear chat").click();
  await page.getByText("What are the biggest risks?").click();
  await expect(page.locator(".ask-cite")).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  expect(requests).toEqual([]);
  await page.getByText("View sample report").click();
  await page.getByRole("button", { name: "Ask AI" }).click();
  await expect(page.locator(".ask-turn")).toHaveCount(0);
});

test("Ask AI handles paraphrases and keeps risk summaries separate from specific questions", async ({ page }) => {
  await page.getByText("View sample report").click();
  await page.getByRole("button", { name: "Ask AI" }).click();
  const input = page.getByLabel("Ask a question");
  const ask = async question => {
    const turns = page.locator(".ask-turn");
    const count = await turns.count();
    await input.fill(question);
    await input.press("Enter");
    await expect(turns).toHaveCount(count + 1);
    await expect(input).toBeEnabled();
    return turns.last();
  };
  // A summary only needs the report already on screen.
  await page.context().setOffline(true);
  const risks = await ask("any clauses that are risky");
  await expect(risks.locator(".ask-response")).toContainText("3 of 5 clauses");
  await expect(risks.locator(".ask-meta")).toHaveText([/Clause 4 /, /Clause 2 /, /Clause 3 /]);
  await page.context().setOffline(false);
  for (const [question, number] of [
    ["Can they kick me off?", 3], ["Can they update the rules whenever they want?", 2],
    ["Can I sue them?", 4], ["How can I rectify my data?", 5], ["How do I export my info?", 1],
  ]) {
    const turn = await ask(question);
    await expect(turn.locator(".ask-meta").first()).toContainText("Clause " + number);
  }
  const missing = await ask("Any risky clauses about selling my data?");
  await expect(missing.locator(".ask-response")).toContainText("couldn’t find");
  await expect(missing.locator(".ask-cite")).toHaveCount(0);
});

test("automatically recover if the OpenAI reader returns an empty loading page", async ({ page }) => {
  const url = "https://openai.com/policies/row-terms-of-use/";
  const formats = [];
  await page.route(url, route => route.abort());
  await page.route("https://r.jina.ai/**", route => {
    const format = route.request().headers()["x-respond-with"];
    formats.push(format);
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "text/plain",
      body: format ? "<html><head><style>body{color:black}</style></head><body>Loading…</body></html>"
        : "Title: Terms of Use\n\nMarkdown Content:\n" + clause,
    });
  });
  await page.getByText("Enter URL").click();
  await page.locator('input[type="url"]').fill(url);
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".results .analysis-note")).toContainText("Jina Reader · formatted text");
  await expect(page.locator(".kf-text")).toContainText(clause);
  await expect(page.locator(".results .analysis-note")).toContainText("Formatting changes");
  expect(formats).toEqual(["html", undefined]);
});

test("extract answers on device and cite short unclassified lines", async ({ page }) => {
  const short = "Appeals are due in 30 days.";
  await page.locator("textarea").fill("All disputes shall be resolved exclusively by binding arbitration in California. " + short);
  await page.getByText("Analyze Document").click();
  await page.getByRole("button", { name: "Ask AI" }).click();
  const field = page.getByLabel("Ask a question");
  const ask = async question => {
    await field.fill(question);
    await field.press("Enter");
    await expect(field).toBeEnabled();
    return page.locator(".ask-turn").last();
  };
  const where = await ask("Which state handles disputes?");
  await expect(where.locator(".ask-answer")).toHaveText("California");
  await page.context().setOffline(true);
  const deadline = await ask("How long do I have to appeal?");
  await expect(deadline.locator(".ask-answer")).toHaveText("30 days");
  await expect(deadline.locator(".ask-meta").first()).toContainText("Unrated");
  await deadline.locator(".ask-cite").first().click();
  await expect(page.locator(".source-match")).toHaveText(short);
  await page.getByText("Back to chat").click();
  const missing = await ask("What is the capital of France?");
  await expect(missing.locator(".ask-answer")).toHaveCount(0);
  await expect(missing.locator(".ask-response")).toContainText("couldn’t find");
  await page.context().setOffline(false);
});

test("reader download failure preserves semantic citations", async ({ page }) => {
  await page.route("**/models/reader.onnx", route => route.abort());
  await page.getByText("View sample report").click();
  await page.getByRole("button", { name: "Ask AI" }).click();
  await page.getByRole("button", { name: "Where are disputes resolved?" }).click();
  await expect(page.locator(".ask-response")).toContainText("reader is unavailable");
  await expect(page.locator(".ask-quote").first()).toContainText("California");
  await expect(page.locator(".ask-answer")).toHaveCount(0);
});
