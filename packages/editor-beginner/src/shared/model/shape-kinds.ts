import type { DrawnShape } from '@photo/doc';
import { msg } from '@photo/editor';
import {
  ArrowRightIcon,
  CircleIcon,
  type LucideIcon,
  MessageSquareIcon,
  MinusIcon,
  PentagonIcon,
  SquareIcon,
  StarIcon,
} from 'lucide-react';

/** Every shape, by the option of the layer it is. */
export const SHAPE_KINDS: readonly {
  shape: DrawnShape;
  name: string;
  icon: LucideIcon;
}[] = [
  { shape: 'rect', name: msg('Rectangle'), icon: SquareIcon },
  { shape: 'ellipse', name: msg('Ellipse'), icon: CircleIcon },
  { shape: 'polygon', name: msg('Polygon'), icon: PentagonIcon },
  { shape: 'star', name: msg('Star'), icon: StarIcon },
  { shape: 'bubble', name: msg('Speech bubble'), icon: MessageSquareIcon },
  { shape: 'arrow', name: msg('Arrow'), icon: ArrowRightIcon },
  { shape: 'line', name: msg('Line'), icon: MinusIcon },
];
