/** Limites de uso (baldes de fichas): contêm robôs, tentativa e erro de códigos e spam. */

export class Limiter {
  /** @param {number} burst quantos de uma vez @param {number} perSecond reposição @param {() => number} [now] */
  constructor(burst, perSecond, now = Date.now) {
    this.burst = burst;
    this.rate = perSecond / 1000;
    this.now = now;
    /** @type {Map<string, { left: number, at: number }>} */
    this.buckets = new Map();
  }

  /** Consome uma unidade; false quando passou do limite. @param {string} key */
  take(key) {
    const now = this.now();
    const bucket = this.buckets.get(key) || { left: this.burst, at: now };
    bucket.left = Math.min(this.burst, bucket.left + (now - bucket.at) * this.rate);
    bucket.at = now;
    this.buckets.set(key, bucket);
    if (this.buckets.size > 5000) this.sweep(now);
    if (bucket.left < 1) return false;
    bucket.left--;
    return true;
  }

  /** Devolve uma unidade: a tentativa foi legítima. @param {string} key */
  give(key) {
    const bucket = this.buckets.get(key);
    if (bucket) bucket.left = Math.min(this.burst, bucket.left + 1);
  }

  /** @param {number} now */
  sweep(now) {
    for (const [key, b] of this.buckets) if (b.left + (now - b.at) * this.rate >= this.burst) this.buckets.delete(key);
  }
}
