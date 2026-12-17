export function csvCell(value: string) {
  const flattened = value
    .replaceAll('"', '""')
    .replaceAll("\r", " ")
    .replaceAll("\n", " ");
  const safe = /^[\s\u0000-\u0020\u200B-\u200D\u2060]*[=+\-@]/.test(flattened)
    ? `'${flattened}`
    : flattened;
  return `"${safe}"`;
}
