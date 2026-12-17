// Repository queries return newest-first with one extra row to signal truncation.
export function latestReplies<T>(rows: readonly T[], limit: number): T[] {
  return rows.slice(0, limit).reverse();
}
