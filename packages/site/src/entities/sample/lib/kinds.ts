import { msg } from '@photo/editor/i18n';

import type { SampleKind } from '../model/types';

/** A kind of sample as the pages show it: its name and its cards' shadow. */
export type SampleKindLook = {
  kind: SampleKind;
  name: string;
  shadow: string;
  hover: string;
};

/** The kinds, in the order the pages list them. */
export const SAMPLE_KINDS: readonly SampleKindLook[] = [
  {
    kind: 'photo',
    name: msg('Photos'),
    shadow: 'shadow-pop-up pop-cast-sky',
    hover: 'group-hover:shadow-pop-xl group-hover:pop-cast-sky',
  },
  {
    kind: 'design',
    name: msg('Design'),
    shadow: 'shadow-pop-up pop-cast-tang',
    hover: 'group-hover:shadow-pop-xl group-hover:pop-cast-tang',
  },
  {
    kind: 'photos',
    name: msg('Many photos'),
    shadow: 'shadow-pop-up pop-cast-mint',
    hover: 'group-hover:shadow-pop-xl group-hover:pop-cast-mint',
  },
];

export const kindOf = (kind: SampleKind): SampleKindLook =>
  SAMPLE_KINDS.find((each) => each.kind === kind) ?? SAMPLE_KINDS[0];
