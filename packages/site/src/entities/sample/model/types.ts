/** One thing Claude did: what it is, what it said, the tool it called. */
export type SampleStep = {
  name: string;
  say: string;
  /** The tool as the app names it: "add_layer · text". */
  tool: string;
};

/** A sample: a request Claude worked through in the desktop app. */
export type Sample = {
  id: string;
  title: string;
  request: string;
  /** The finished picture's shape, so cards keep their place as it loads. */
  width: number;
  height: number;
  /** The widest step's width over height: the replay's stage fits it. */
  widest: number;
  steps: readonly SampleStep[];
};
