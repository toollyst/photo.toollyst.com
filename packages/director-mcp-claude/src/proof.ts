// Before the bridge sends the pairing's token, the app shows it is the app
// (RT-40): anything could listen on the fixed port while the app is closed.
// The bridge names its pairing by a key id (not the token's hash) and sends
// a nonce; the app answers an HMAC of the nonce keyed by the token's hash,
// which only it keeps. The same words are in the app's endpoint
// (@photo/director-mcp-http's proof.ts); this package imports nothing of
// ours, so test-director holds the two together.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

/** What the bridge sends to ask, for the pairing of `token`. */
export function challengeFor(token: string, nonce: string) {
  const tokenHash = sha256(token);
  return {
    body: { key: sha256(`toollyst-photo key id\n${tokenHash}`), nonce },
    /** Whether `proof` is the app's answer. */
    answers(proof: unknown): boolean {
      if (typeof proof !== 'string') return false;
      const expected = Buffer.from(
        createHmac('sha256', tokenHash)
          .update(`toollyst-photo server proof\n${nonce}`)
          .digest('hex'),
      );
      const given = Buffer.from(proof);
      return (
        given.length === expected.length && timingSafeEqual(given, expected)
      );
    },
  };
}
