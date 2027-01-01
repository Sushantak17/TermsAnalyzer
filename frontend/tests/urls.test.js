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
  assert.equal(readerText(page), "Rights We may change these terms at any time without notice.");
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

test("direct and reader HTML isolate policy content with the same whitespace and exclusions", async t => {
  const html = `<!doctype html><html><head><title>Terms</title></head><body>
    Ignore this sidebar with enough words to count as a clause.
    <main><h2 id="contents">On this page</h2><nav aria-labelledby="contents">links</nav>
    <p>We may <b>change</b> these terms at any time without <i>notice</i>.</p>
    <p hidden>Hidden</p><form>Private</form><aside>Ads</aside><div style="display:none">Hidden</div>
    <p aria-hidden="true">Hidden</p><script>doSomething()</script><button>Click</button>
    <p>You can re<em>quest</em> your data at any time.</p></main></body></html>`;
  const expected = "We may change these terms at any time without notice. You can request your data at any time.";
  const sources = [];
  const url = "https://example.org/terms";
  let blocked = false;
  t.mock.method(globalThis, "fetch", async (address, options) => {
    if (address === url) {
      if (blocked) throw new Error("CORS");
      return new Response(html, { headers: { "content-type": "text/html" } });
    }
    assert.equal(options.headers["X-Respond-With"], "html");
    return new Response(html);
  });
  assert.equal(await readUrl(url, undefined, value => sources.push(value)), expected);
  blocked = true;
  assert.equal(await readUrl(url, undefined, value => sources.push(value)), expected);
  assert.deepEqual(sources, ["Direct URL", "Jina Reader · HTML"]);
});

test("reader HTML challenges never become a report", async t => {
  t.mock.method(globalThis, "fetch", async address => {
    if (!address.startsWith("https://r.jina.ai/")) throw new Error("CORS");
    return new Response("<html><title>Just a moment...</title><body>Please wait while we verify that you are human.</body></html>");
  });
  await assert.rejects(readUrl("https://example.org/terms"), /denied access/);
});

test("a transient reader error retries without custom headers and stops after two attempts", async t => {
  const url = "https://openai.com/policies/row-terms-of-use/";
  const calls = [];
  t.mock.method(globalThis, "fetch", async (address, options) => {
    if (address === url) throw new Error("CORS");
    calls.push([address, options.headers, options.credentials, options.referrerPolicy]);
    return new Response("Unavailable", { status: 503 });
  });
  await assert.rejects(readUrl(url + "#section"), /unavailable/);
  assert.deepEqual(calls, [
    ["https://r.jina.ai/" + url, { "X-Respond-With": "html" }, "omit", "no-referrer"],
    ["https://r.jina.ai/" + url, undefined, "omit", "no-referrer"],
  ]);
});

test("never retry rate limits or access challenges as a different format", async t => {
  for (const response of [
    new Response("", { status: 403 }), new Response("", { status: 429 }),
    new Response("Warning: Target URL returned error 403\nMarkdown Content: Original site returned an error and did not grant access."),
    new Response("<html><title>Just a moment...</title><body>Hold on while we complete verification on this browser.</body></html>"),
  ]) {
    const requests = t.mock.method(globalThis, "fetch", async address => {
      if (!address.startsWith("https://r.jina.ai/")) throw new TypeError("CORS");
      return response;
    });
    await assert.rejects(readUrl("https://example.org/terms"), /access|rate limit/);
    assert.equal(requests.mock.callCount(), 2);
    requests.mock.restore();
  }
});
