/** A file of a generator's model, as the catalog pins it. */
export type GeneratorFile = {
  name: string;
  url: string;
  sha256: string;
  bytes: number;
  /** What it is to the model: its diffusion model, text encoder or VAE. */
  role?: 'diffusion' | 'text-encoder' | 'vae';
};

/** A generator's model: its id and pinned files. */
export type GeneratorModel = { id: string; files: readonly GeneratorFile[] };

/** What to make: a picture from words, or the masked part of one. */
export type GenerateRequest = {
  model: GeneratorModel;
  /** What to make, in words. */
  prompt: string;
  /** Pixels, multiples of 16. */
  width: number;
  height: number;
  /** The picture to change (PNG, `width` × `height`): what stays, and what the new part fits. */
  image?: Uint8Array;
  /** Where to make something new (PNG, white), over `image`. */
  mask?: Uint8Array;
  /** Pictures for what is made to follow (PNG). */
  references?: readonly Uint8Array[];
  /** The first variation's seed; each next one the one after. */
  seed: number;
  /** How many variations, 1–4. */
  count: number;
};

/**
 * The generator's server: whether it is up now, and how long it stays up
 * after its last picture (ms; 0: it stops as soon as it is done).
 */
export type GeneratorState = { running: boolean; keepMs: number };

/** The longest the server may stay up with nothing to do: an hour. */
export const GENERATOR_KEEP_MAX = 60 * 60_000;

/**
 * Makes pictures with a model run on the device (Photoshop's Generative
 * Fill and Generate Image). The model's files are large (gigabytes) and
 * download only when the person asks, checked against their pinned hashes;
 * nothing leaves the device. Only an app that can run native code has one
 * (the desktop app).
 */
export interface ImageGenerator {
  /** Whether all of the model's files are on the device. */
  isKept(model: GeneratorModel): Promise<boolean>;
  /** Downloads the model's files (and what runs them) that are not here yet. */
  download(
    model: GeneratorModel,
    onProgress: (received: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<void>;
  /** Removes the model's files from the device. */
  remove(model: GeneratorModel): Promise<void>;
  /**
   * The variations made (PNG, `width` × `height` each); throws when the
   * model is not on the device. `onProgress`: steps done of all of them.
   */
  generate(
    request: GenerateRequest,
    onProgress?: (done: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<Uint8Array[]>;
  /**
   * Whether its server is up. While it is, the next picture starts at
   * once; it holds the model in memory, and other programs on this
   * computer can reach it (it takes no key).
   */
  status(): Promise<GeneratorState>;
  /** How long the server stays up after its last picture (0–`GENERATOR_KEEP_MAX` ms), kept for next time. */
  keepFor(ms: number): Promise<void>;
  /** Stops the server now; the next picture starts it again. */
  stop(): Promise<void>;
}
