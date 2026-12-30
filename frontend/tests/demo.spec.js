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
  await page.getByRole("button", { name: "Export" }).click();
  const pending = page.waitForEvent("download");
  await page.getByText("Download PDF Report").click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  expect(await file.failure()).toBeNull();
});

test("analyze a text PDF and handle blocked URL imports", async ({ page }) => {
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
  await page.route("https://example.org/terms", route => route.abort());
  await page.getByText("Enter URL").click();
  await page.locator('input[type="url"]').fill("https://example.org/terms");
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".error-banner")).toContainText("Paste Text");
});

test("read an HTTPS page that explicitly allows cross-origin requests", async ({ page }) => {
  await page.route("https://example.org/terms", route => route.fulfill({
    headers: { "access-control-allow-origin": "*" },
    contentType: "text/html",
    body: `<html><body><nav>Ignore this</nav><p>${clause}</p></body></html>`,
  }));
  await page.getByText("Enter URL").click();
  await page.locator('input[type="url"]').fill("https://example.org/terms");
  await page.getByText("Analyze Document").click();
  await expect(page.locator(".kf-text")).toContainText(clause);
});
