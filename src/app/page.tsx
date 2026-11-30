import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [
    { getAuthenticatedUser },
    { clinicLandingPath },
    { getUserClinicMemberships },
  ] = await Promise.all([
    import("@/features/auth/lib/server-auth"),
    import("@/features/onboarding/lib/onboarding"),
    import("@/features/onboarding/lib/user-clinics"),
  ]);

  const user = await getAuthenticatedUser();
  const memberships = await getUserClinicMemberships(user.id);

  if (memberships.length === 0) {
    redirect("/onboarding");
  }

  redirect(clinicLandingPath(memberships));
}
