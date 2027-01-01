// The sentence at the top of a page on a phone (PhoneTop): a count in words, and how long somebody has waited.

const WORDS = "no one two three four five six seven eight nine ten eleven twelve".split(" ");

/** "three" up to twelve, then the digits, as writing does it. */
export const inWords = (n: number): string => WORDS[n] ?? n.toLocaleString("en-GB");

/** "Three things", "One thing", "No things": the count that starts a sentence. */
export function counted(n: number, one: string, many = `${one}s`): string {
  const w = inWords(n);
  return `${w[0]!.toUpperCase()}${w.slice(1)} ${n === 1 ? one : many}`;
}

/** "42 minutes", "1 hour", "3 days": how long since, in whole words. */
export function waitedFor(iso: string, now = Date.now()): string {
  const min = Math.max(1, Math.floor((now - Date.parse(iso)) / 60_000));
  const [n, unit] =
    min < 60
      ? [min, "minute"]
      : min < 48 * 60
        ? [Math.floor(min / 60), "hour"]
        : [Math.floor(min / 1440), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
