import {
  type Area,
  type AreaShape,
  isOver,
  newAreaShape,
  normalizeArea,
  type Sampled,
  type Stroke,
  sameData,
  strokeAsk,
} from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import {
  type AreaChange,
  answerJob,
  areaEdit,
  areaLooks,
  CHANGE_LABELS,
  sampledNow,
  selectArea,
  selectionInside,
} from './area';

/*
 * Selecting with a brush: over what is selected already, stroke by stroke,
 * each adding to it or taking away. One spreads to the edges of what it is
 * rubbed over (`quick`), one finds the thing under it (`object`), one is as
 * it was painted (`paint`, Photoshop's Quick Mask).
 */

/** What becomes of a stroke. */
export type SelectBrush = 'quick' | 'object' | 'paint';

const looks = ({ from, upTo, without }: Sampled) => [from, upTo, without ?? []];

/** Whether strokes of a shape go on in another: the same brush, on the same picture. */
const goesOn = (last: AreaShape, made: AreaShape): last is OverShape =>
  isOver(last) &&
  last.kind === made.kind &&
  sameData(looks(last as Sampled), looks(made as Sampled));

type OverShape = Extract<AreaShape, { kind: SelectBrush }> & {
  strokes: Stroke[];
};

/** What strokes make, and how. */
export type Brushed = {
  brush: SelectBrush;
  strokes: readonly Stroke[];
  /** `add` unless told: on what is selected, those that erase taking from it. `subtract`: all of them the other way round. */
  change?: AreaChange;
  /** Looks at this layer alone. */
  from?: string;
};

/** The shape strokes make on their own. */
function shapeOf(photo: PhotoDocument, { brush, strokes, from }: Brushed) {
  const made = sampledNow(
    photo,
    newAreaShape({
      kind: brush,
      strokes: [...strokes],
      over: true,
      ...(from && brush !== 'paint' ? { from } : {}),
    } as AreaShape),
  );
  return made && isOver(made) ? made : null;
}

const turned = (strokes: readonly Stroke[]) =>
  strokes.map((stroke) => ({ ...stroke, erase: !stroke.erase }));

/**
 * Paints strokes on the selection: they go on with those before them of the
 * same brush, else on all that is selected, its soft edge and what was done
 * to it as a whole kept. Null where nothing would change: taking away from
 * no selection.
 */
export function brushArea(
  photo: PhotoDocument,
  { change = 'add', ...given }: Brushed,
): Edit<true> | null {
  const brushed =
    change === 'subtract'
      ? { ...given, strokes: turned(given.strokes) }
      : given;
  const made = shapeOf(photo, brushed);
  if (!made) return null;
  if (change === 'intersect') {
    return selectArea(
      photo,
      {
        kind: 'area',
        area: {
          parts: [{ op: 'add', shape: made }],
          feather: 0,
          invert: false,
        },
      },
      change,
    );
  }
  const now = change === 'replace' ? undefined : photo.area;
  if (!now && made.strokes.every(({ erase }) => erase)) return null;
  let parts: Area['parts'];
  const last = now?.parts.at(-1);
  const isChanged =
    now && (now.feather > 0 || now.invert || !!now.modify?.length);
  if (now && last && !isChanged && !last.off && goesOn(last.shape, made)) {
    const { shape } = last;
    const whole = { ...shape, strokes: [...shape.strokes, ...made.strokes] };
    parts = [...now.parts.slice(0, -1), { ...last, shape: whole }];
  } else {
    const before: Area['parts'] = isChanged
      ? [{ op: 'add', shape: selectionInside(now) }]
      : (now?.parts ?? []);
    parts = [...before, { op: 'add', shape: made }];
  }
  const area = normalizeArea({
    parts,
    feather: 0,
    invert: false,
    decontaminate: now?.decontaminate,
  });
  if (!area) return null;
  const away = made.strokes.at(-1)?.erase;
  return areaEdit(
    photo,
    CHANGE_LABELS[now ? (away ? 'subtract' : 'add') : 'replace'],
    area,
  );
}

/**
 * What strokes painted next go on: all that is selected but the shape they
 * go on in (`under`, null for nothing), and those before them in that. Null
 * where they would change nothing (`brushArea`).
 */
export function strokeGround(
  photo: PhotoDocument,
  brushed: Brushed,
): { under: Area | null; strokes: Stroke[] } | null {
  const area = brushArea(photo, brushed)?.area;
  const last = area?.parts.at(-1)?.shape;
  if (!area || !last || !isOver(last)) return null;
  const parts = area.parts.slice(0, -1);
  return {
    under: parts.length ? { parts, feather: 0, invert: false } : null,
    strokes: last.strokes.slice(0, -brushed.strokes.length),
  };
}

/** The strokes the last ones given come after, them too: what a model is asked about each goes by those before it. */
function strokesOf(photo: PhotoDocument, brushed: Brushed) {
  const last = brushArea(photo, brushed)?.area?.parts.at(-1)?.shape;
  if (!last) return null;
  const shape = last.kind === 'area' ? last.area.parts[0].shape : last;
  return isOver(shape) ? shape : null;
}

/**
 * The same with what a model has to say first: the thing under each stroke
 * of `object`, so that the selection is there as soon as it is made.
 */
export async function brushFlow(
  photo: PhotoDocument,
  brushed: Brushed,
  { answer }: Pick<PhotoPorts, 'answer'>,
): Promise<Flow<true>> {
  const shape = strokesOf(photo, brushed);
  if (!shape) return { problem: 'nothing' };
  if (shape.kind === 'object') {
    const all = shape.strokes;
    for (let i = all.length - brushed.strokes.length; i < all.length; i++) {
      const under = strokeAsk(all.slice(0, i + 1));
      await answer(answerJob(photo, { kind: 'object', under }, shape));
    }
  }
  const area: Area = {
    parts: [{ op: 'add', shape }],
    feather: 0,
    invert: false,
  };
  return guarded(
    photo,
    { also: (now) => [now.area, areaLooks(now, area).at] },
    (now) => brushArea(now, brushed),
  );
}
