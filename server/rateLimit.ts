/** Token-bucket rate limiter with lazy refill. In-memory and per-process. */
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; updatedAt: number }>();

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
  ) {}

  consume(key: string, cost = 1, now = Date.now()): boolean {
    const bucket = this.buckets.get(key);
    if (!bucket) {
      this.buckets.set(key, { tokens: this.capacity - cost, updatedAt: now });
      return cost <= this.capacity;
    }
    const elapsedSec = Math.max(0, (now - bucket.updatedAt) / 1000);
    const refilled = Math.min(this.capacity, bucket.tokens + elapsedSec * this.refillPerSecond);
    if (refilled < cost) {
      bucket.tokens = refilled;
      bucket.updatedAt = now;
      return false;
    }
    bucket.tokens = refilled - cost;
    bucket.updatedAt = now;
    return true;
  }

  /** Returns true when `cost` tokens are currently available, without consuming. */
  canConsume(key: string, cost = 1, now = Date.now()): boolean {
    const bucket = this.buckets.get(key);
    if (!bucket) return cost <= this.capacity;
    const elapsedSec = Math.max(0, (now - bucket.updatedAt) / 1000);
    const refilled = Math.min(this.capacity, bucket.tokens + elapsedSec * this.refillPerSecond);
    return refilled >= cost;
  }

  /** Removes stale buckets to keep memory bounded. */
  prune(now = Date.now(), maxAgeMs = 15 * 60 * 1000): void {
    if (this.buckets.size < 5000) return;
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.updatedAt > maxAgeMs) this.buckets.delete(key);
    }
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

/** Multi-window limiter: atomically checks several limiters before consuming. */
export function consumeAll(limiters: Array<[RateLimiter, string]>, cost = 1): boolean {
  const now = Date.now();
  for (const [limiter, key] of limiters) {
    if (!limiter.canConsume(key, cost, now)) return false;
  }
  for (const [limiter, key] of limiters) limiter.consume(key, cost, now);
  return true;
}
