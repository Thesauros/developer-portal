// What an amount field keeps of what was typed or pasted: digits and one
// decimal point, at most `decimals` places and `digits` whole digits. Letters,
// a minus sign, an exponent or a second point never reach the field, so it
// cannot hold a negative number, text or an absurd size.
//
// The interface is English, so a comma is a thousands separator ("10,000").
// A single comma that cannot be one ("1,5" or "2,25") is read as the decimal
// comma people type out of habit.
export function typedAmount(raw, { decimals = 6, digits = 12 } = {}) {
  let text = String(raw ?? "").replace(/[\s '_]/g, "");
  const commas = (text.match(/,/g) || []).length;
  if (commas === 1 && !text.includes(".") && !/,\d{3}(?!\d)/.test(text))
    text = text.replace(",", ".");
  text = text.replace(/,/g, "").replace(/[^\d.]/g, "");
  const point = text.indexOf(".");
  let whole = (point < 0 ? text : text.slice(0, point)).replace(/^0+(?=\d)/, "");
  whole = whole.slice(0, digits);
  if (point < 0 || decimals === 0) return whole;
  const fraction = text.slice(point + 1).replace(/\./g, "").slice(0, decimals);
  return `${whole || "0"}.${fraction}`;
}
