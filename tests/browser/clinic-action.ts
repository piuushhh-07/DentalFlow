// The isolated browser test must never create a hosted clinic.
export async function createClinic(_state: unknown, data: FormData) {
  const result = document.createElement("output");
  result.textContent = JSON.stringify(Object.fromEntries(data));
  document.body.append(result);
  return {};
}
