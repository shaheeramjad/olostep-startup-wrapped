/**
 * The year a Wrapped is about. Wrapped season runs from December into January, so in January a
 * new Wrapped still covers the year that just ended (a "2027" Wrapped made on 10 January would
 * be nearly empty). From February on, it is the current year. UTC, like every date here.
 */
export function wrappedYear(now: Date): number {
  const year = now.getUTCFullYear();
  return now.getUTCMonth() === 0 ? year - 1 : year;
}
