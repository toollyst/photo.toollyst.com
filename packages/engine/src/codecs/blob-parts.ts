/*
 * A large file's bytes in the order they are written, handed to the
 * browser a part at a time: once `most` bytes have gathered they become a
 * Blob, which holds them outside this thread's memory (and, past what the
 * browser keeps in memory, on the disk), and are let go. Pure.
 */

/** The bytes gathered before they become a Blob. */
export const PART_BYTES = 8 * 1024 * 1024;

/** A part of a file: bytes, or a Blob of them. */
export type FilePart = Uint8Array | Blob;

/** The bytes a part holds. */
export const sizeOf = (part: FilePart) =>
  part instanceof Blob ? part.size : part.length;

export class BlobParts {
  private blobs: Blob[] = [];
  private gathered: Uint8Array[] = [];
  private held = 0;
  /** Every byte written so far. */
  length = 0;

  // A field, not a parameter property: Node's threads in the tests run
  // this file with its types stripped only.
  private readonly most: number;
  constructor(most: number = PART_BYTES) {
    this.most = most;
  }

  push(bytes: Uint8Array) {
    if (!bytes.length) return;
    this.gathered.push(bytes);
    this.held += bytes.length;
    this.length += bytes.length;
    if (this.held >= this.most) this.hand();
  }

  private hand() {
    if (!this.held) return;
    this.blobs.push(new Blob(this.gathered as BlobPart[]));
    this.gathered = [];
    this.held = 0;
  }

  /** The Blobs, in order; what is left becomes the last. */
  take(): Blob[] {
    this.hand();
    return this.blobs;
  }
}
