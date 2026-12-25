export type ClinicAccessActionState = Readonly<{
  status: "success" | "error" | "";
  message: string;
}>;

export async function changeClinicAccess(
  _previousState: ClinicAccessActionState,
  formData: FormData,
): Promise<ClinicAccessActionState> {
  const result = document.createElement("output");
  result.textContent = JSON.stringify(Object.fromEntries(formData.entries()));
  document.body.append(result);
  return { status: "success", message: "Synthetic action completed." };
}
