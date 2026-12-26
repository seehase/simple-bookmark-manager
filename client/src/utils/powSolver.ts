import type { PowChallengeResponse, PowSolution } from '@sbm/shared';

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Solves a self-hosted SHA-256 Proof-of-Work challenge in the browser using WebCrypto.
 * Yields periodically so the UI stays responsive.
 */
export async function solvePowChallenge(challenge: PowChallengeResponse): Promise<PowSolution> {
  const encoder = new TextEncoder();
  const prefix = '0'.repeat(challenge.difficulty);

  for (let nonce = 0; nonce <= 50_000_000; nonce += 1) {
    const data = encoder.encode(`${challenge.challenge}:${challenge.salt}:${nonce}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    if (toHex(digest).startsWith(prefix)) {
      return { ...challenge, nonce };
    }
    if (nonce > 0 && nonce % 2000 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  throw new Error('Unable to solve verification challenge');
}
