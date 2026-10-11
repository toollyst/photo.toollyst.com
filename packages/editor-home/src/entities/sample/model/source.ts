import { type Sample, sampleSource } from '@photo/editor';
import { useEffect, useState } from 'react';

/** The samples last read: Home again shows them at once, never an empty grid. */
let known: Sample[] | null = null;

/**
 * The samples Home shows, from the source the distribution registered with
 * the editor: null while they first load.
 */
export function useSamples(): Sample[] | null {
  const [samples, setSamples] = useState<Sample[] | null>(known);
  useEffect(() => {
    let live = true;
    sampleSource()
      .list()
      .then(
        (list) => {
          known = list;
          if (live) setSamples(list);
        },
        () => live && setSamples(known ?? []),
      );
    return () => {
      live = false;
    };
  }, []);
  return samples;
}
