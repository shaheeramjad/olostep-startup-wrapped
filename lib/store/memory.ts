import type { ShareClaim, Store, WrappedRecord } from './types';

interface Entry<T> {
  value: T;
  expiresAt: number;
}

/**
 * In-memory store for local development and tests. Data lives in one process only, so on a
 * serverless host (several instances) use the Upstash store instead.
 */
export class MemoryStore implements Store {
  private readonly records = new Map<string, Entry<WrappedRecord>>();
  private readonly latest = new Map<string, Entry<string>>();
  private readonly locks = new Map<string, Entry<true>>();
  private readonly counters = new Map<string, Entry<number>>();
  private readonly boards = new Map<string, Entry<Map<string, number>>>();
  private readonly claims = new Map<string, Entry<ShareClaim>>();
  private readonly boardSlugs = new Map<string, Entry<string>>();
  readonly kind = 'memory' as const;

  constructor(private readonly now: () => number = Date.now) {}

  private read<T>(map: Map<string, Entry<T>>, key: string): T | null {
    const entry = map.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      map.delete(key);
      return null;
    }
    return entry.value;
  }

  private write<T>(map: Map<string, Entry<T>>, key: string, value: T, ttlSeconds: number): void {
    // Like Redis, which refuses `SET ... EX 0`: tests must not pass with an expiry production rejects.
    if (!(ttlSeconds > 0)) throw new Error(`invalid expire time ${ttlSeconds}`);
    map.set(key, { value, expiresAt: this.now() + ttlSeconds * 1000 });
  }

  async getRecord(slug: string) {
    const record = this.read(this.records, slug);
    // A copy, so callers cannot change stored state by accident.
    return record ? structuredClone(record) : null;
  }

  async putRecord(record: WrappedRecord, ttlSeconds: number) {
    this.write(this.records, record.slug, structuredClone(record), ttlSeconds);
  }

  async getLatestSlug(domain: string) {
    return this.read(this.latest, domain);
  }

  async setLatestSlug(domain: string, slug: string, ttlSeconds: number) {
    this.write(this.latest, domain, slug, ttlSeconds);
  }

  async clearLatestSlug(domain: string) {
    this.latest.delete(domain);
  }

  async acquireLock(key: string, ttlSeconds: number) {
    if (this.read(this.locks, key)) return false;
    this.write(this.locks, key, true as const, ttlSeconds);
    return true;
  }

  async releaseLock(key: string) {
    this.locks.delete(key);
  }

  async increment(key: string, by: number, ttlSeconds: number) {
    const entry = this.counters.get(key);
    if (!entry || entry.expiresAt <= this.now()) {
      this.write(this.counters, key, by, ttlSeconds);
      return by;
    }
    entry.value += by;
    return entry.value;
  }

  async getCounters(keys: readonly string[]) {
    return keys.map((key) => this.read(this.counters, key) ?? 0);
  }

  async setScore(board: string, member: string, score: number, ttlSeconds: number) {
    const scores = this.read(this.boards, board) ?? new Map<string, number>();
    scores.set(member, score);
    this.write(this.boards, board, scores, ttlSeconds);
  }

  async rankScore(board: string, score: number) {
    const scores = [...(this.read(this.boards, board)?.values() ?? [])];
    return { below: scores.filter((s) => s < score).length, total: scores.length };
  }

  async topScores(board: string, count: number) {
    return [...(this.read(this.boards, board)?.entries() ?? [])]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => b.score - a.score || b.member.localeCompare(a.member))
      .slice(0, Math.max(0, count));
  }

  async setBoardSlug(board: string, member: string, slug: string, ttlSeconds: number) {
    this.write(this.boardSlugs, `${board}:${member}`, slug, ttlSeconds);
  }

  async getBoardSlugs(board: string, members: readonly string[]) {
    return members.map((member) => this.read(this.boardSlugs, `${board}:${member}`));
  }

  async putClaim(claim: ShareClaim, ttlSeconds: number) {
    this.write(this.claims, claim.id, structuredClone(claim), ttlSeconds);
  }

  async getClaim(id: string) {
    const claim = this.read(this.claims, id);
    return claim ? structuredClone(claim) : null;
  }

  async listClaims() {
    // Maps keep insertion order, and a re-put keeps its place: oldest first.
    return [...this.claims.keys()].flatMap((id) => {
      const claim = this.read(this.claims, id);
      return claim ? [structuredClone(claim)] : [];
    });
  }
}
