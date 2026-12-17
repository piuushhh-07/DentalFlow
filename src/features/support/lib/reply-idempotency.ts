type ReplyIdentity = Readonly<{
  actorUserId: string;
  senderRole: string;
  body: string;
}>;

// An idempotency key may only replay the exact authorized message.
export function matchesSupportReply(
  existing: ReplyIdentity,
  requested: ReplyIdentity,
): boolean {
  return (
    existing.actorUserId === requested.actorUserId &&
    existing.senderRole === requested.senderRole &&
    existing.body === requested.body
  );
}
