import { installedFonts, msg, variableFontAxes } from '@photo/editor';
import {
  type FontAxes,
  fontEpoch,
  knowFont,
  LOCAL_FONT,
  localFontName,
  onFonts,
  weightsOf,
} from '@photo/engine';
import { useEffect, useState, useSyncExternalStore } from 'react';

const WEIGHTS: readonly { value: number; name: string }[] = [
  { value: 100, name: msg('Thin') },
  { value: 200, name: msg('Extra Light') },
  { value: 300, name: msg('Light') },
  { value: 400, name: msg('Regular') },
  { value: 500, name: msg('Medium') },
  { value: 600, name: msg('Semibold') },
  { value: 700, name: msg('Bold') },
  { value: 800, name: msg('Extra Bold') },
  { value: 900, name: msg('Black') },
];
const EVERY = WEIGHTS.map(({ value }) => value);

/** One of a font's weights, or a face of a family on the device, as a menu has it. */
export type Face = {
  id: string;
  name: string;
  /** Its name is the font's own, not one of ours to say in another language. */
  own: boolean;
  style: { weight: number } | { font: string };
};

const weightFace = (weight: number): Face => ({
  id: String(weight),
  name: WEIGHTS.find(({ value }) => value === weight)?.name ?? String(weight),
  own: false,
  style: { weight },
});

/** The faces on the device of the family a font there is of. */
async function familyFaces(name: string): Promise<Face[]> {
  const all = await installedFonts();
  const own = all.find((each) => each.name === name);
  return own
    ? all
        .filter((each) => each.family === own.family)
        .map((each) => ({
          id: each.name,
          name: each.style || each.fullName,
          own: true,
          style: { font: `${LOCAL_FONT}${each.name}` },
        }))
    : [];
}

/**
 * The faces a font can be set in: a Google font's weights, a family's faces
 * on the device; none for a file, which is one face.
 */
export function useFaces(font: string): readonly Face[] {
  // What weights a Google font has is known once their list is here.
  useSyncExternalStore(onFonts, fontEpoch, fontEpoch);
  const local = localFontName(font);
  const [family, setFamily] = useState<{ of: string; faces: Face[] }>();
  const [, setKnown] = useState('');
  useEffect(() => {
    let live = true;
    if (local) {
      void familyFaces(local).then(
        (faces) => live && setFamily({ of: local, faces }),
      );
    } else void knowFont(font).then(() => live && setKnown(font));
    return () => {
      live = false;
    };
  }, [font, local]);
  if (local) return family?.of === local ? family.faces : [];
  if (font.startsWith('a:')) return [];
  return (weightsOf(font) ?? EVERY).map(weightFace);
}

/** The face a text is in: of the weights there are, the nearest to the one asked for. */
export function faceIn(
  faces: readonly Face[],
  font: string,
  weight: number,
): Face | undefined {
  const far = ({ style }: Face) =>
    'font' in style
      ? style.font === font
        ? -1
        : Number.POSITIVE_INFINITY
      : Math.abs(style.weight - weight);
  return faces.reduce<Face | undefined>(
    (best, face) => (!best || far(face) < far(best) ? face : best),
    undefined,
  );
}

/** What a font varies; null while it is read, and for one that doesn't. */
export function useAxes(font: string): FontAxes | null {
  const [found, setFound] = useState<{ font: string; axes: FontAxes | null }>();
  useEffect(() => {
    if (!/^[al]:/.test(font)) return;
    let live = true;
    void variableFontAxes(font).then(
      (axes) => live && setFound({ font, axes }),
    );
    return () => {
      live = false;
    };
  }, [font]);
  return found?.font === font && found.axes?.axes.length ? found.axes : null;
}
