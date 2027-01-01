'use client';

import { type Eyes, useSeenAs } from '../../../shared/model/stage/seen-as';
import { matrixOf } from '../model/eyes';

/** The pictures on a stage by those eyes, and nothing else on it. */
const SEEN_BY: Record<Eyes, string> = {
  protan: '[&_[data-seen-by]_:is(canvas,img)]:[filter:url(#eyes-protan)]',
  deutan: '[&_[data-seen-by]_:is(canvas,img)]:[filter:url(#eyes-deutan)]',
  tritan: '[&_[data-seen-by]_:is(canvas,img)]:[filter:url(#eyes-tritan)]',
};

/** The class of a stage looked at by other eyes. */
export const useEyesClass = (): string | undefined => {
  const eyes = useSeenAs((s) => s.eyes);
  return eyes ? SEEN_BY[eyes] : undefined;
};

/** What the class names: an SVG filter, which counts in linear light. */
export function EyesFilter() {
  const eyes = useSeenAs((s) => s.eyes);
  if (!eyes) return null;
  return (
    <svg aria-hidden="true" className="absolute size-0">
      <filter id={`eyes-${eyes}`} x="0" y="0" width="1" height="1">
        <feColorMatrix type="matrix" values={matrixOf(eyes)} />
      </filter>
    </svg>
  );
}
