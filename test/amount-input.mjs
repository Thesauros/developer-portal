import assert from "node:assert/strict";
import { test } from "node:test";
import { typedAmount } from "../lib/amount-input.mjs";

test("an amount field keeps digits and one point only", () => {
  for (const [typed, kept] of [
    ["10000", "10000"],
    ["12.5", "12.5"],
    ["12.", "12."],
    [".5", "0.5"],
    ["-50", "50"],
    ["тест", ""],
    ["abc12def", "12"],
    ["1e9", "19"],
    ["1.2.3", "1.23"],
    ["  2 500 ", "2500"],
    ["007", "7"],
    ["0", "0"],
    ["0.000001", "0.000001"],
  ])
    assert.equal(typedAmount(typed), kept, typed);
});

test("no more than six decimal places and twelve whole digits", () => {
  assert.equal(typedAmount("1.1234567"), "1.123456");
  assert.equal(typedAmount("9".repeat(20)), "9".repeat(12));
  assert.equal(typedAmount("12345678901", { digits: 9 }), "123456789");
  assert.equal(typedAmount("3.75", { decimals: 0 }), "3");
});

test("commas: thousands in English, a decimal comma when it cannot be one", () => {
  assert.equal(typedAmount("10,000"), "10000");
  assert.equal(typedAmount("1,250,000.50"), "1250000.50");
  assert.equal(typedAmount("1,5"), "1.5");
  assert.equal(typedAmount("2,25"), "2.25");
  assert.equal(typedAmount("0,0001"), "0.0001");
});

import { navigationRedirect } from "../lib/navigation-guard.mjs";
test("a data address opened in the address bar leads to the app; the app's own requests get data", () => {
  const ask = (headers) =>
    navigationRedirect(new Request("http://x/app/onchain?vault=base", { headers }));
  const away = ask({ "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" });
  assert.equal(away.status, 303);
  assert.equal(away.headers.get("location"), "/app/individual");
  assert.equal(ask({ "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" }), null);
  assert.equal(ask({ "sec-fetch-mode": "same-origin", "sec-fetch-dest": "empty" }), null);
  // Scripts and servers send no fetch metadata.
  assert.equal(ask({}), null);
  assert.equal(ask({ accept: "*/*" }), null);
  // Over plain HTTP a browser sends no fetch metadata; its page load asks for HTML.
  const plain = ask({ accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" });
  assert.equal(plain.status, 303);
});
