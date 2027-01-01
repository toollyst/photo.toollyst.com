/*
 * Words as the text half of SigLIP 2 takes them: Gemma's pieces, a
 * SentencePiece model whose pieces each have a place in the order they were
 * merged in. Any language: what it has no piece for is its bytes.
 */

/** What a space is in a piece. */
const SPACE = '▁';

export type Pieces = {
  /** The numbers of a text's pieces, ended and filled up as the model wants, `most` of them. */
  of: (text: string, most: number) => number[];
};

/** A protobuf's fields: its number, and its bytes or its number. */
function* fields(
  bytes: Uint8Array,
  from = 0,
  to = bytes.length,
): Generator<{ field: number; at: number; end: number; value: number }> {
  let at = from;
  const varint = () => {
    let value = 0;
    let scale = 1;
    for (;;) {
      if (at >= bytes.length) throw new Error('Not a SentencePiece model.');
      const byte = bytes[at++];
      value += (byte & 127) * scale;
      if (byte < 128) return value;
      scale *= 128;
    }
  };
  while (at < to) {
    const key = varint();
    const field = Math.floor(key / 8);
    // No field has this number: what follows is padding.
    if (!field) return;
    switch (key % 8) {
      case 0:
        yield { field, at, end: at, value: varint() };
        break;
      case 1:
        at += 8;
        break;
      case 2: {
        const size = varint();
        yield { field, at, end: at + size, value: 0 };
        at += size;
        break;
      }
      case 5:
        yield { field, at, end: at + 4, value: 0 };
        at += 4;
        break;
      default:
        throw new Error('Not a SentencePiece model.');
    }
  }
}

/** Normal pieces, and a byte's: what text is made of. */
const NORMAL = 1;
const BYTE = 6;

/** Reads a SentencePiece model file (`tokenizer.model`). */
export function readPieces(file: ArrayBuffer): Pieces {
  const bytes = new Uint8Array(file);
  const view = new DataView(file);
  const text = new TextDecoder();
  /** Each piece's number, and its score: the higher, the sooner it is merged. */
  const pieces = new Map<string, { id: number; score: number }>();
  const byteIds: number[] = [];
  let id = 0;
  for (const each of fields(bytes)) {
    if (each.field !== 1) continue;
    let piece = '';
    let score = 0;
    let type = NORMAL;
    for (const { field, at, end, value } of fields(bytes, each.at, each.end)) {
      if (field === 1) piece = text.decode(bytes.subarray(at, end));
      else if (field === 2) score = view.getFloat32(at, true);
      else if (field === 3) type = value;
    }
    if (type === BYTE) byteIds[Number.parseInt(piece.slice(1, -1), 16)] = id;
    else if (type === NORMAL) pieces.set(piece, { id, score });
    id++;
  }
  if (!pieces.size) throw new Error('Not a SentencePiece model.');

  const encoder = new TextEncoder();
  const merged = (words: string): number[] => {
    const parts = Array.from(words);
    for (;;) {
      let best = Number.NEGATIVE_INFINITY;
      let at = -1;
      for (let i = 0; i + 1 < parts.length; i++) {
        const score = pieces.get(parts[i] + parts[i + 1])?.score;
        // The first of those as good.
        if (score !== undefined && score > best) [best, at] = [score, i];
      }
      if (at < 0) break;
      parts.splice(at, 2, parts[at] + parts[at + 1]);
    }
    return parts.flatMap((part) => {
      const piece = pieces.get(part);
      if (piece) return [piece.id];
      return Array.from(encoder.encode(part), (byte) => byteIds[byte]);
    });
  };

  const [PAD, END] = [0, 1];
  return {
    of(words, most) {
      const said = words
        // Hangul in its letters put together, as people type it; the model
        // knows other writing as it comes.
        .replace(/[\u1100-\u11ff]+/g, (letters) => letters.normalize('NFC'))
        .toLowerCase()
        .trim()
        .replace(/\s+/g, SPACE);
      const ids = [...merged(said).slice(0, most - 1), END];
      return [...ids, ...new Array<number>(most - ids.length).fill(PAD)];
    },
  };
}
