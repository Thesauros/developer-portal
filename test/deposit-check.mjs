import assert from "node:assert/strict";
import { test } from "node:test";
import { amountUnits, depositProblem } from "../lib/deposit-check.mjs";

const vault = { token: "USDC", minDeposit: 1, batchLimit: 100000, batchRoom: 100000 };
const check = (text, over = {}, options) =>
  depositProblem(amountUnits(text), { ...vault, ...over }, options);

test("an amount below the contract's minimum is refused before signing in", () => {
  assert.equal(check("0.5"), "The minimum deposit is 1.00 USDC.");
  assert.equal(check("1"), "");
  assert.equal(check("0"), "");
  assert.equal(check(""), "");
});

test("an amount over one batch is refused, with the batch's own room first", () => {
  assert.equal(check("100000"), "");
  assert.match(check("100000000000"), /^At most 100,000 USDC fit in one batch/);
  assert.match(
    check("2500", { batchRoom: 2000 }),
    /^The open batch has room for 2,000.00 USDC more/,
  );
  assert.equal(check("2000", { batchRoom: 2000 }), "");
  assert.equal(check("5", { batchRoom: 0 }), "The open batch is full. A deposit can go in the next one.");
});

test("the calculator checks one batch's limit, not today's room", () => {
  assert.equal(check("2500", { batchRoom: 0 }, { room: false }), "");
  assert.equal(check("999999999", {}, { room: false }), "One batch takes at most 100,000 USDC.");
  assert.equal(check("0.5", {}, { room: false }), "The minimum deposit is 1.00 USDC.");
});

test("limits the vault has not read yet do not refuse anything", () => {
  assert.equal(check("0.5", { minDeposit: null }), "");
  assert.equal(check("100000000000", { batchLimit: null, batchRoom: null }), "");
});
