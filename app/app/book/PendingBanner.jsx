"use client";
import { useState } from "react";
import b from "./book.module.css";

const WHAT = {
  approve: "USDC approval",
  deposit: "deposit request",
  redeem: "withdrawal request",
  claim: "collection",
  cancel: "cancellation",
};
const HASH = /^0x[0-9a-f]{64}$/i;

// A transaction of this wallet on the vault whose outcome the page does not
// know yet. While this tab is asking the wallet, the form says so and nothing
// shows here. Once a hash is known it is checked by itself; the person is asked
// for something only when the page cannot find out alone.
export default function PendingBanner({ batch, explorer }) {
  const [replacing, setReplacing] = useState(false);
  const pending = batch.pending;
  if (!pending) return null;
  const what = WHAT[pending.kind] || "transaction";
  const link = pending.hash ? explorer + "/tx/" + pending.hash : null;
  if (batch.signing)
    return pending.hash ? (
      <p className={`${b.banner} ${b.pendingLine}`} role="status">
        <span className={b.pendingDot} aria-hidden="true" />
        <span>
          Your {what} is sent. Waiting for Base to confirm it.{" "}
          <a href={link} target="_blank" rel="noreferrer">
            View transaction ↗
          </a>
        </span>
      </p>
    ) : null;
  const typed = (batch.recoveryHash || "").trim();
  const valid = HASH.test(typed);
  const asking = !pending.hash || replacing;
  const checking = batch.busy;
  return (
    <section className={`${b.banner} ${b.recovery}`} aria-labelledby="pending-title">
      <div className={b.recoveryText}>
        <strong id="pending-title">Your {what} is not confirmed yet</strong>
        <p>
          {pending.hash
            ? "The page checks it every few seconds. New requests wait until it settles, so nothing runs twice."
            : "Your wallet did not report back. If it sent the transaction, paste its hash from the wallet’s activity. If it did not, send the request again."}
        </p>
      </div>
      <div className={b.recoveryActions}>
        {pending.hash && (
          <button className={b.secondary} onClick={() => batch.recover()} disabled={checking}>
            {checking ? "Checking…" : "Check now"}
          </button>
        )}
        {batch.retrySaved && (
          <button
            className={b.secondary}
            onClick={() => batch.retrySaved()}
            disabled={checking}
            title="Sends the same request with the same nonce, so it can run only once"
          >
            Send again from wallet
          </button>
        )}
        {link && (
          <a className={b.recoveryLink} href={link} target="_blank" rel="noreferrer">
            View transaction ↗
          </a>
        )}
        {pending.hash && !replacing && (
          <button className={b.linkButton} onClick={() => setReplacing(true)}>
            Sped it up or replaced it in your wallet?
          </button>
        )}
      </div>
      {asking && (
        <form
          className={b.hashForm}
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && !checking) batch.recover();
          }}
        >
          <label htmlFor="pending-hash">
            {pending.hash ? "Hash of the new transaction" : "Transaction hash from your wallet"}
          </label>
          <div>
            <input
              id="pending-hash"
              placeholder="0x…"
              spellCheck={false}
              autoComplete="off"
              value={batch.recoveryHash}
              aria-invalid={typed !== "" && !valid}
              aria-describedby="pending-hash-note"
              onChange={(event) => batch.setRecoveryHash(event.target.value.trim())}
            />
            <button className={b.secondary} type="submit" disabled={!valid || checking}>
              Check this hash
            </button>
          </div>
          <p id="pending-hash-note" className={typed && !valid ? b.hintBad : b.hint}>
            {typed && !valid
              ? "A transaction hash is 0x followed by 64 characters."
              : "It starts with 0x. Your wallet shows it in the transaction’s details."}
          </p>
        </form>
      )}
      {batch.message && !checking && (
        <p className={b.hint} role="status">
          {batch.message}
        </p>
      )}
    </section>
  );
}
