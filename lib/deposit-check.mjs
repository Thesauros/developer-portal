import { crosschainAmount } from "./crosschain-transactions.mjs";

// The same figures the app's tables show: two decimals, thousands separated.
const money = (value, digits = 2) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

// An amount as typed, in the token's smallest units, or null when it is not
// one (empty, or more than six decimal places).
export function amountUnits(text) {
  if (!text) return null;
  try {
    return crosschainAmount(text);
  } catch {
    return null;
  }
}

const toUnits = (value) =>
  value == null || !Number.isFinite(value) ? null : BigInt(Math.round(value * 1e6));

// What stops an amount from going into the vault as one deposit: below the
// contract's minimum, or more than the open batch (or any batch) takes. The
// same words on Earn's form, for a guest and a wallet, and in the calculator.
// `room: false` checks against the batch limit only, for amounts that are not
// going into today's batch. `vault` carries minDeposit, batchLimit and
// batchRoom in whole tokens, as the vault book gives them.
export function depositProblem(units, vault, { room = true } = {}) {
  if (units == null || units <= 0n) return "";
  const token = vault.token || "USDC";
  const minimum = toUnits(vault.minDeposit);
  if (minimum != null && units < minimum)
    return `The minimum deposit is ${money(vault.minDeposit)} ${token}.`;
  const limit = toUnits(vault.batchLimit);
  const left = room ? toUnits(vault.batchRoom) : null;
  if (left != null && limit != null && left < limit && units > left)
    return left <= 0n
      ? "The open batch is full. A deposit can go in the next one."
      : `The open batch has room for ${money(vault.batchRoom)} ${token} more; the rest can go in a later batch.`;
  if (limit != null && units > limit)
    return room
      ? `At most ${money(vault.batchLimit, 0)} ${token} fit in one batch; the rest can go in a later one.`
      : `One batch takes at most ${money(vault.batchLimit, 0)} ${token}.`;
  return "";
}
