export function csvCell(value: string) {
  const flattened = value
    .replaceAll('"', '""')
    .replaceAll("\r", " ")
    .replaceAll("\n", " ");
  const safe = /^[\u0000-\u0020]*[=+\-@]/.test(flattened)
    ? `'${flattened}`
    : flattened;
  return `"${safe}"`;
}
