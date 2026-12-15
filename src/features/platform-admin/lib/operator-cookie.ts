export const operatorLogin = "/platform-admin/sign-in";

// This session is used only by server-side operator requests. Clinic and
// patient clients keep their existing, independent Supabase cookie.
export const operatorCookie = {
  name: "dentalflow-operator-auth",
  path: "/platform-admin",
  sameSite: "strict" as const,
  httpOnly: true,
  secure:
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321",
};
