// The endpoint shows a client it is the app before the client sends a
// pairing's token (RT-40): anything could listen on the fixed port while the
// app is closed. The client sends a key id and a nonce; the app answers an
// HMAC of the nonce keyed by the token's hash, which only it (and the token's
// holder) knows. The key id names the pairing without giving the hash away.
// The same words are in the Claude Desktop extension's bridge
// (@photo/director-mcp-claude, which imports nothing of ours); test-director
// holds the two together.
import { createHash, createHmac } from 'node:crypto';

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

/** A token's hash, as the pairings keep it. */
export const tokenHashOf = (token: string) => sha256(token);

/** The id a client names its pairing by: not the hash itself. */
export const keyIdOf = (tokenHash: string) =>
  sha256(`toollyst-photo key id\n${tokenHash}`);

/** The answer to `nonce` for the pairing with `tokenHash`. */
export const proofOf = (tokenHash: string, nonce: string) =>
  createHmac('sha256', tokenHash)
    .update(`toollyst-photo server proof\n${nonce}`)
    .digest('hex');
