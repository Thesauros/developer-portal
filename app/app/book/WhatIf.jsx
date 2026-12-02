"use client";
import { typedAmount } from "../../../lib/amount-input.mjs";
import { useMemo, useState } from "react";
import { DAY } from "../../../lib/vault-metrics.mjs";
import { PLANNED_PERFORMANCE_FEE } from "../../../lib/vault-facts.mjs";
import { dateLabel, money, Section, Segmented, signed } from "./parts";
import { PERIODS } from "./IndexPage";
import { amountUnits, depositProblem } from "../../../lib/deposit-check.mjs";
import b from "./book.module.css";

// The reading of a chained series nearest a moment, within a day of it.
const near = (series, at) =>
  (series || []).reduce(
    (best, point) =>
      Math.abs(point.at - at) <= 1.1 * DAY &&
      (!best || Math.abs(point.at - at) < Math.abs(best.at - at))
        ? point
        : best,
    null,
  );

// What a real amount would have done over a real period: in Thesauros, from
// share prices, and in the Market Average over exactly the same days.
export default function WhatIf({ book, navigate }) {
  const [amount, setAmount] = useState("10000");
  const [days, setDays] = useState(30);
  const value = Number(amount) || 0;
  // The calculator takes what one deposit could be: from the vault's minimum
  // to what one batch takes. A larger sum would not have earned these rates.
  const problem = depositProblem(amountUnits(amount), book.vault, { room: false });
  const shown = problem || !value ? null : value;
  const ours = book.product.record.measure.series;
  const index = book.index;
  const result = useMemo(() => {
    if (!ours?.length || !index?.series?.length) return null;
    const end = Math.min(ours.at(-1).at, index.series.at(-1).at);
    const start = Math.max(ours[0].at, index.series[0].at);
    const from = days ? Math.max(end - days * DAY, start) : start;
    const a = near(ours, from),
      c = near(ours, end),
      ia = near(index.series, from),
      ic = near(index.series, end);
    if (!a || !c || !ia || !ic || c.at <= a.at) return null;
    return {
      from: a.at,
      to: c.at,
      gain: value * (c.level / a.level - 1),
      indexGain: value * (ic.level / ia.level - 1),
    };
  }, [ours, index, days, value]);
  if (!result) return null;
  const max = Math.max(result.gain, result.indexGain, 0.000001);
  const cell = (number) => (shown == null ? "—" : money(number));
  const bar = (gain, color) => (
    <span className={b.gain}>
      <span className={b.gainTrack}>
        <i
          style={{
            width: shown == null ? 0 : Math.max((Math.max(gain, 0) / max) * 100, 1) + "%",
            background: color,
          }}
        />
      </span>
      {shown == null ? "—" : signed(gain)}
    </span>
  );
  return (
    <Section
      id="what-if"
      title="What if you had deposited"
      lede={`From ${dateLabel(result.from, false)} to ${dateLabel(result.to, false)}, from real share prices. Past results; rates change.`}
      aside={
        <div className={b.controls}>
          <label className={b.inlineField}>
            <span className={b.amount}>
              <input
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(typedAmount(event.target.value, { digits: 9 }))}
                aria-label="Amount"
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? "what-if-note" : undefined}
              />
              USDC
            </span>
          </label>
          <Segmented label="Period" value={days} onChange={setDays} options={PERIODS} />
        </div>
      }
    >
      {problem && (
        <p className={b.hintBad} id="what-if-note" role="status">
          {problem}
        </p>
      )}
      <div className={b.tableWrap}>
        <table className={`${b.table} ${b.whatIf}`}>
          <thead>
            <tr>
              <th />
              <th>Gain</th>
              <th className={b.num}>Value now</th>
              <th className={b.num}>After the planned {PLANNED_PERFORMANCE_FEE}% fee</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td data-cell="vault">
                <strong>Thesauros</strong>
              </td>
              <td data-label="Gain">{bar(result.gain, "var(--blue)")}</td>
              <td className={b.num} data-label="Value now">
                {cell(value + result.gain)}
              </td>
              <td
                className={b.num}
                data-label={`After the planned ${PLANNED_PERFORMANCE_FEE}% fee`}
              >
                {cell(value + result.gain * (1 - PLANNED_PERFORMANCE_FEE / 100))}
              </td>
            </tr>
            <tr className={b.comparisonRow}>
              <td data-cell="vault">
                <button className={b.rowLink} onClick={() => navigate("index")}>
                  Market Average
                </button>
              </td>
              <td data-label="Gain">{bar(result.indexGain, "#5f7183")}</td>
              <td className={b.num} data-label="Value now">
                {cell(value + result.indexGain)}
              </td>
              <td className={b.num} data-label="After fees">
                <span className={b.quiet}>no fee</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className={b.footnote}>
        No fee is charged today. The Market Average is a measure, not something
        you can deposit into.
      </p>
    </Section>
  );
}
