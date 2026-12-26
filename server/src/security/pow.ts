import crypto from 'node:crypto';
import type { PowChallengeResponse, PowSolution } from '@sbm/shared';

const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_REPLAY_ENTRIES = 5000;

export class PowService {
  private readonly usedChallenges = new Map<string, number>();

  constructor(private readonly secret: string) {}

  private sign(
    challenge: string,
    salt: string,
    difficulty: number,
    issuedAt: number,
    expiresAt: number,
  ): string {
    return crypto
      .createHmac('sha256', this.secret)
      .update(`${challenge}:${salt}:${difficulty}:${issuedAt}:${expiresAt}`)
      .digest('hex');
  }

  createChallenge(difficulty: number, now = Date.now()): PowChallengeResponse {
    const salt = crypto.randomBytes(16).toString('hex');
    const challenge = crypto.randomBytes(16).toString('hex');
    const issuedAt = now;
    const expiresAt = now + CHALLENGE_TTL_MS;
    const signature = this.sign(challenge, salt, difficulty, issuedAt, expiresAt);
    return { challenge, salt, difficulty, issuedAt, expiresAt, signature };
  }

  verifySolution(
    solution: PowSolution,
    expectedDifficulty: number,
    options: { now?: number; minFillMs?: number } = {},
  ): { ok: true } | { ok: false; reason: string } {
    const now = options.now ?? Date.now();
    const minFillMs = options.minFillMs ?? 1500;

    if (solution.difficulty < expectedDifficulty) {
      return { ok: false, reason: 'Invalid verification difficulty' };
    }
    if (now > solution.expiresAt) {
      return { ok: false, reason: 'Verification challenge expired — please try again' };
    }
    if (minFillMs > 0 && now - solution.issuedAt < minFillMs) {
      return { ok: false, reason: 'Form submitted too quickly — please wait a moment and retry' };
    }
    if (!Number.isInteger(solution.nonce) || solution.nonce < 0 || solution.nonce > 50_000_000) {
      return { ok: false, reason: 'Invalid verification solution' };
    }

    const expectedSig = this.sign(
      solution.challenge,
      solution.salt,
      solution.difficulty,
      solution.issuedAt,
      solution.expiresAt,
    );
    const sigBuf = Buffer.from(solution.signature, 'utf-8');
    const expBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { ok: false, reason: 'Invalid verification signature' };
    }

    // Evict expired replay entries periodically
    if (this.usedChallenges.size >= MAX_REPLAY_ENTRIES) {
      for (const [key, exp] of this.usedChallenges) {
        if (exp <= now) this.usedChallenges.delete(key);
      }
    }
    if (this.usedChallenges.has(solution.challenge)) {
      return { ok: false, reason: 'Verification challenge already used — please retry' };
    }

    const digest = crypto
      .createHash('sha256')
      .update(`${solution.challenge}:${solution.salt}:${solution.nonce}`)
      .digest('hex');
    const requiredPrefix = '0'.repeat(solution.difficulty);
    if (!digest.startsWith(requiredPrefix)) {
      return { ok: false, reason: 'Proof-of-work verification failed' };
    }

    this.usedChallenges.set(solution.challenge, solution.expiresAt);
    return { ok: true };
  }
}
