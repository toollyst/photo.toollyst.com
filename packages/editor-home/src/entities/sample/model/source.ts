import { type Sample, sampleSource } from '@photo/editor';
import { useEffect, useState } from 'react';

/**
 * The samples Home shows, from the source the distribution registered with
 * the editor: null while they load.
 */
export function useSamples(): Sample[] | null {
  const [samples, setSamples] = useState<Sample[] | null>(null);
  useEffect(() => {
    let live = true;
    sampleSource()
      .list()
      .then(
        (list) => live && setSamples(list),
        () => live && setSamples([]),
      );
    return () => {
      live = false;
    };
  }, []);
  return samples;
}
