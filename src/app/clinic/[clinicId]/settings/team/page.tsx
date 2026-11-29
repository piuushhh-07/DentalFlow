import { notFound, redirect } from "next/navigation";
import { z } from "zod";

export default async function ClinicTeamSettingsAlias({
  params,
}: {
  params: Promise<{ clinicId: string }>;
}) {
  const resolvedParams = await params;
  const clinicId = z.string().uuid().safeParse(resolvedParams.clinicId);
  if (!clinicId.success) notFound();

  redirect(`/clinic/${clinicId.data}/settings/staff`);
}
