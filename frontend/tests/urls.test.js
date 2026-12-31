import test from "node:test";
import assert from "node:assert/strict";
import { parseAddress, canUseReader, readerText, readUrl } from "../src/browser/urls.js";

test("accept HTTPS and Markdown links and drop private fragments", () => {
  const url = "https://openai.com/policies/row-terms-of-use/";
  assert.equal(parseAddress(`[${url}](${url}#fees)`).href, url);
  assert.ok(canUseReader(parseAddress(url)));
  for (const input of ["http://example.org/", "data:text/html,hi", "https://name:pwd@example.org/"]) {
    assert.throws(() => parseAddress(input));
  }
});

test("do not share private hosts, IPs, special ports or query strings", () => {
  for (const host of ["localhost", "[::1]", "127.1", "docs.local", "my.internal", "example.org:8080", "example.org/?secret=1"]) {
    assert.equal(canUseReader(parseAddress("https://" + host)), false);
  }
});

test("strip reader metadata and formatting and reject access challenges", () => {
  const page = "Title: Example\n\nMarkdown Content:\n## Rights\n\nWe may **change** [these terms](https://example.org) at any time without notice.";
  assert.equal(readerText(page), "Rights\n\nWe may change these terms at any time without notice.");
  assert.throws(() => readerText("Warning: Target URL returned error 403\n" + page));
  assert.throws(() => readerText("some non-document error"));
});

test("skip the external reader for sensitive paths and reserved hosts", () => {
  for (const address of [
    "intranet.example.org/docs", "gateway.home.arpa", "service.corp", "r.jina.ai/example.org",
    "example.org/%70rivate/file", "example.org/invite/123", "example.org/reset-password",
    "example.org/file/1234567890abcdef12345678", "example.org/file/abc%2540example.org",
    "example.org/%", "example.org/5e18f801-34aa-4581-9b0c-0d5abfcc42ae",
  ]) {
    assert.equal(canUseReader(parseAddress("https://" + address)), false, address);
  }
});

test("visible authentication denials never trigger a reader request", async t => {
  for (const status of [401, 403, 407]) {
    const requests = t.mock.method(globalThis, "fetch", async () => new Response(null, { status }));
    await assert.rejects(readUrl("https://example.org/terms"), /denied access/);
    assert.equal(requests.mock.callCount(), 1);
    requests.mock.restore();
  }
});

test("retry unreadable text once and omit credentials, referrers and fragments", async t => {
  const page = "https://example.org/terms";
  const clause = "We may change these terms at any time without notice.";
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push([url, options.credentials, options.referrerPolicy]);
    return new Response(url === page ? "Loading" : "Markdown Content: " + clause);
  });
  const steps = [];
  assert.equal(await readUrl(page + "#personal", step => steps.push(step)), clause);
  assert.deepEqual(steps, ["Importing public page with Jina Reader"]);
  assert.deepEqual(requests, [
    [page, "omit", "no-referrer"], ["https://r.jina.ai/" + page, "omit", "no-referrer"],
  ]);
});
