import assert from "node:assert/strict";
import test from "node:test";
import { asset, confirmHTML, loginHTML } from "../pages.mjs";

// The pages run under a nonce-only CSP: style attributes and foreign origins would be blocked silently
test("sign-in pages need no inline styles and load nothing from elsewhere", () => {
  for (const html of [loginHTML("better_auth"), loginHTML("mock"), confirmHTML()]) {
    assert.doesNotMatch(html, /\sstyle="/u);
    assert.doesNotMatch(html, /https?:\/\//u);
    assert.match(html, /<style nonce="__NONCE__">/u);
    assert.match(html, /<script nonce="__NONCE__">/u);
  }
});

test("only the bundled fonts are served", () => {
  assert.ok(asset("metropolis-700.woff2")?.length > 1000);
  assert.ok(asset("merriweather.woff2")?.length > 1000);
  assert.ok(asset("wordmark.woff2")?.length > 1000);
  for (const name of ["../server-core.mjs", "..%2Fpage.css", "page.css", "", "metropolis-700.woff2/../x"]) assert.equal(asset(name), undefined);
});
