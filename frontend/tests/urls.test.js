import test from "node:test";
import assert from "node:assert/strict";
import { parseAddress, canUseReader, readerText } from "../src/browser/urls.js";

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
