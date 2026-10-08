import type { PathOp } from '@photo/engine';
import {
  type LucideIcon,
  SquaresExcludeIcon,
  SquaresIntersectIcon,
  SquaresSubtractIcon,
  SquaresUniteIcon,
} from 'lucide-react';

import { msg } from '../../../shared/i18n';

/** The ways to combine shapes, as menus and ⌘K offer them. */
export const COMBINE_OPS: {
  op: PathOp;
  /** In the Combine menu. */
  label: string;
  /** In ⌘K, on its own. */
  command: string;
  /** What it leaves, for its tooltip. */
  hint: string;
  icon: LucideIcon;
}[] = [
  {
    op: 'unite',
    label: msg('Unite'),
    command: msg('Unite shapes'),
    hint: msg('One shape of them all.'),
    icon: SquaresUniteIcon,
  },
  {
    op: 'subtract',
    label: msg('Subtract front'),
    command: msg('Subtract front shapes'),
    hint: msg('The bottom shape, less the ones in front of it.'),
    icon: SquaresSubtractIcon,
  },
  {
    op: 'intersect',
    label: msg('Intersect'),
    command: msg('Intersect shapes'),
    hint: msg('Only where they all overlap.'),
    icon: SquaresIntersectIcon,
  },
  {
    op: 'exclude',
    label: msg('Exclude'),
    command: msg('Exclude shape overlap'),
    hint: msg('Only where they do not overlap.'),
    icon: SquaresExcludeIcon,
  },
];
