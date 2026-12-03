export type LivenessResult = Readonly<{
  status: 200;
  body: Readonly<{ status: "ok" }>;
}>;

export function evaluateLiveness(): LivenessResult {
  return {
    status: 200,
    body: { status: "ok" },
  };
}
