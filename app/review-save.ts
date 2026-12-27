export type ReviewEvent = {
  receipt: string;
  key: string;
  at: string;
  previous: string | null;
  value: string | null;
};
export type ReviewState = {
  cardReview: Record<string, string>;
  cardHistory: ReviewEvent[];
};
export function reviewState(
  p: Record<string, unknown>,
  group: string,
): ReviewState {
  const cardReview = (p["cardReview:" + group] || {}) as Record<string, string>;
  const events = p["cardHistory:" + group];
  return {
    cardReview,
    cardHistory: Array.isArray(events)
      ? events.filter(
          (e) =>
            e &&
            typeof e.key === "string" &&
            typeof e.receipt === "string" &&
            typeof e.at === "string",
        )
      : [],
  };
}
// A successful HTTP response alone does not confirm what the next session will load.
export async function verifiedReview(
  event: ReviewEvent,
  write: () => Promise<void>,
  read: () => Promise<ReviewState>,
) {
  let failure: unknown;
  try {
    await write();
  } catch (error) {
    failure = error;
  }
  const actual = await read();
  const recorded = actual.cardHistory.some(
    (e) =>
      e.receipt === event.receipt &&
      e.key === event.key &&
      e.value === event.value,
  );
  if (!recorded || (actual.cardReview[event.key] ?? null) !== event.value)
    throw failure || Error("unverified");
  return actual;
}
