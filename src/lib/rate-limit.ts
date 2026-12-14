// Counts attempts per key in memory. The clock is passed in so it can be tested.
// One app process serves a hospital; a restart clears the counts.

export function createRateLimiter(maxAttempts: number, windowMs: number) {
  const attempts = new Map<string, { count: number; resetAt: number }>();

  const current = (key: string, now: number) => {
    const entry = attempts.get(key);
    if (entry && entry.resetAt <= now) {
      attempts.delete(key);
      return undefined;
    }
    return entry;
  };

  return {
    isBlocked(key: string, now = Date.now()): boolean {
      return (current(key, now)?.count ?? 0) >= maxAttempts;
    },
    record(key: string, now = Date.now()): void {
      const entry = current(key, now);
      if (entry) {
        entry.count += 1;
        return;
      }
      // Unknown phone numbers also land here, so keep the map from growing without limit.
      if (attempts.size >= 10_000) {
        for (const [old, value] of attempts) if (value.resetAt <= now) attempts.delete(old);
        if (attempts.size >= 10_000) attempts.delete(attempts.keys().next().value!);
      }
      attempts.set(key, { count: 1, resetAt: now + windowMs });
    },
    reset(key: string): void {
      attempts.delete(key);
    },
  };
}
