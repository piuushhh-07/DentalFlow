export function patientDirectoryHref(
  basePath: string,
  options: { query?: string; archived?: boolean; page?: number } = {},
) {
  const params = new URLSearchParams();
  if (options.archived) params.set("view", "archived");
  if (options.query) params.set("q", options.query);
  if (options.page !== undefined && options.page > 1) {
    params.set("page", String(options.page));
  }
  const search = params.toString();
  return search ? `${basePath}?${search}` : basePath;
}
