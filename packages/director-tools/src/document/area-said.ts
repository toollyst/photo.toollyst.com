// What is selected, and the shapes of a mask, in an agent's words.

import type { JsonObject } from '@photo/director-mcp';
import { edgeNow } from '@photo/doc';
import { type Area, type AreaShape, EDGE_VALUES } from '@photo/engine';

/** What a shape found in the picture was found by, as a person may have changed it since. */
export function foundBy(shape: AreaShape): string {
  const at = ({ x, y }: { x: number; y: number }) =>
    ` at ${Math.round(x * 1000) / 1000}, ${Math.round(y * 1000) / 1000}`;
  switch (shape.kind) {
    case 'object':
      return shape.at ? ` (${shape.take ?? 'part'})${at(shape.at)}` : '';
    case 'named': {
      const { words, boxes } = shape;
      const on = boxes.filter(({ off }) => !off).length;
      return ` “${words}” (${on} of ${boxes.length})`;
    }
    case 'people': {
      const parts = shape.parts.includes('person')
        ? ''
        : shape.parts.join(', ');
      if (shape.person === null) return parts && ` (${parts})`;
      return ` (person ${shape.person + 1}${parts && `: ${parts}`})`;
    }
    case 'color':
      return `${shape.color ? ` ${shape.color}` : ''}${at(shape)} (tolerance ${shape.tolerance}${shape.contiguous ? '' : ', everywhere'})`;
    case 'depth':
      return ` ${shape.near}–${shape.far} (fade ${shape.feather})`;
    case 'range':
      return shape.select === 'sampled'
        ? ''
        : ` ${shape.select}${shape.select === 'luminance' ? ` ${shape.low}–${shape.high}` : ''}`;
    default:
      return '';
  }
}

/** To where a number is told apart: a share of a side to a hundredth of a pixel. */
const told = (value: number) => Math.round(value * 1e4) / 1e4;

/** What its edge is given, as selection's refine takes it: only what is anything. */
export function edgeSaid(area: Area): JsonObject {
  const { strokes, feather: _, ...values } = edgeNow(area);
  const given = Object.entries(values).filter(([, value]) => value);
  return given.length || strokes.length
    ? {
        refined: {
          ...Object.fromEntries(
            given.map(([key, value]) => [key, told(value)]),
          ),
          ...(strokes.length
            ? {
                strokes: strokes.map(({ brush }) => brush).join(', '),
              }
            : {}),
        },
      }
    : {};
}

/** The selection as get_photo says it: its shapes in order, changes, soft edge, inversion. */
export function describeArea(area: Area): JsonObject {
  const said = ({ op, shape }: Area['parts'][number]) => {
    const what =
      shape.kind === 'area'
        ? 'earlier selection'
        : shape.kind === 'moved'
          ? 'transformed selection'
          : 'antialias' in shape
            ? `${shape.kind} (no antialias)`
            : shape.kind + foundBy(shape);
    return op === 'add' ? what : `${op} ${what}`;
  };
  // Its softness alone is said by itself.
  const changed = (area.modify ?? []).filter(
    (change) =>
      change.kind !== 'edge' ||
      change.strokes ||
      EDGE_VALUES.some((key) => change[key]),
  );
  return {
    shapes: area.parts.map(said).join(', '),
    ...(changed.length
      ? {
          changed: changed
            .map(({ kind }) => (kind === 'edge' ? 'refine' : kind))
            .join(', '),
        }
      : {}),
    ...edgeSaid(area),
    ...(area.feather ? { feather: area.feather } : {}),
    ...(area.invert ? { inverted: true } : {}),
  };
}
