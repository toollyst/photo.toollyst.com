import { useEffect, useState } from 'react';

/**
 * A sample Home shows: a finished piece and how it was made, made with AI
 * (`ai`) or by hand (`hand`). Opening it is the source's business (19–21).
 */
export type Sample = {
  id: string;
  name: string;
  made: 'ai' | 'hand';
  /** A picture of the result, ready to show. */
  thumbnail: string;
  /** Its shape, width over height: the card's height comes from it. */
  aspect: number;
  open(): void | Promise<void>;
};

/**
 * Where Home's samples come from. The distribution registers one (the
 * samples on the assets CDN); until then there are none.
 */
export type SampleSource = {
  list(): Promise<Sample[]>;
};

/** No samples: what Home shows until a distribution registers its source. */
export const emptySampleSource: SampleSource = { list: async () => [] };

let source: SampleSource = emptySampleSource;

/** Sets where Home's samples come from (the distribution, at start). */
export function registerSampleSource(next: SampleSource) {
  source = next;
}

/** The samples, read once Home shows: null while they load. */
export function useSamples(): Sample[] | null {
  const [samples, setSamples] = useState<Sample[] | null>(null);
  useEffect(() => {
    let live = true;
    source.list().then(
      (list) => live && setSamples(list),
      () => live && setSamples([]),
    );
    return () => {
      live = false;
    };
  }, []);
  return samples;
}
