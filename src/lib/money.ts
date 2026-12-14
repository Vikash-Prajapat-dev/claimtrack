// Money is integer paise, held as bigint so large claims never lose precision.

export function rupeesToPaise(rupees: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(rupees.trim());
  if (!match) throw new RangeError(`Not a rupee amount: ${JSON.stringify(rupees)}`);
  const [, whole = "0", fraction = ""] = match;
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function formatPaise(paise: bigint): string {
  const sign = paise < 0n ? "-" : "";
  const absolute = paise < 0n ? -paise : paise;
  const whole = new Intl.NumberFormat("en-IN").format(absolute / 100n);
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${sign}₹${whole}.${fraction}`;
}

/** Plain rupees for spreadsheets: no symbol and no grouping. */
export function paiseToDecimal(paise: bigint): string {
  const absolute = paise < 0n ? -paise : paise;
  return `${paise < 0n ? "-" : ""}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, "0")}`;
}
