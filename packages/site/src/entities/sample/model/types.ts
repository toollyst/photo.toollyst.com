/** One thing Claude did: what it is, what it said, the tool it called. */
export type SampleStep = {
  name: string;
  say: string;
  /** The tool as the app names it: "add_layer · text". */
  tool: string;
};

/** What a sample works on: one photo, a design, or several photos. */
export type SampleKind = 'photo' | 'design' | 'photos';

/** A sample: a request Claude worked through in the desktop app. */
export type Sample = {
  id: string;
  kind: SampleKind;
  title: string;
  request: string;
  /** The finished picture's shape, so cards keep their place as it loads. */
  width: number;
  height: number;
  /** The widest step's width over height: the replay's stage fits it. */
  widest: number;
  /**
   * Its own before and after of one photo (`before.webp`, `after.webp`):
   * several photos' steps show sheets, not the one photo compared.
   */
  compare?: boolean;
  /**
   * Why it isn't shown yet: its record uses something the app no longer
   * has. Kept as recorded (the words are as said) until it is recorded
   * again; no page, card or link until then.
   */
  held?: string;
  steps: readonly SampleStep[];
};
