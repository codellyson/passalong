/** "Lagos, Nigeria", or the country alone when the city is unknown. `country` is its two-letter code. */
export function visitorPlace(v: { city: string; country: string }): string {
  if (!v.country) return "";
  const country = new Intl.DisplayNames(["en"], { type: "region" }).of(v.country) ?? v.country;
  // Singapore and Monaco are both.
  return v.city && v.city !== country ? `${v.city}, ${country}` : country;
}

/** The time now in a time zone, as the reader writes the time. */
export function timeIn(zone: string, now: number, locale?: string): string {
  if (!zone) return "";
  return new Date(now).toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  });
}
