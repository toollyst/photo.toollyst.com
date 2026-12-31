import { describe, expect, it } from 'vitest';

import {
  editStepProps,
  globalLightOf,
  type PhotoDocument,
  readDocument,
  savedDocument,
  setGlobalLight,
} from '../../src';
import { add, after, EMPTY } from '../fixtures';

/** Two shapes, each on its board; the boards' ids. */
function twoBoards() {
  let photo = add(EMPTY, 'layer:shape', { values: { shape: 'rect' } });
  photo = add(photo, 'layer:shape', { values: { shape: 'ellipse' } });
  const boards = photo.steps
    .filter((step) => step.toolId === 'layer:board')
    .map((step) => step.id);
  return { photo, boards };
}

const set = (
  photo: PhotoDocument,
  id: string,
  values: Record<string, unknown>,
) =>
  after(
    photo,
    editStepProps(
      photo,
      id,
      Object.entries(values).map(([key, value]) => [`layer.${key}`, value]),
    ),
  );

const valuesOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values ?? {};

describe('global light', () => {
  it('is Photoshop’s 120° at 30° until set', () => {
    expect(globalLightOf(EMPTY)).toEqual({ angle: 120, altitude: 30 });
  });

  it('takes an effect turned to it, and turns every one using it', () => {
    const { photo, boards } = twoBoards();
    const [a, b] = boards;
    let made = set(photo, a, {
      styleShadow: true,
      styleShadowAngle: 45,
      styleShadowGlobal: true,
    });
    // Turned on: its angle is the document's.
    expect(valuesOf(made, a).styleShadowAngle).toBe(120);
    made = set(made, b, {
      styleBevel: true,
      styleBevelGlobal: true,
      styleBevelAltitude: 60,
    });
    expect(valuesOf(made, b)).toMatchObject({
      styleBevelAngle: 120,
      styleBevelAltitude: 30,
    });

    const lit = after(made, setGlobalLight(made, { angle: 90, altitude: 45 }));
    expect(globalLightOf(lit)).toEqual({ angle: 90, altitude: 45 });
    expect(valuesOf(lit, a).styleShadowAngle).toBe(90);
    expect(valuesOf(lit, b)).toMatchObject({
      styleBevelAngle: 90,
      styleBevelAltitude: 45,
    });
  });

  it('moves when one effect using it is turned, as Photoshop does', () => {
    const { photo, boards } = twoBoards();
    const [a, b] = boards;
    let made = set(photo, a, { styleShadow: true, styleShadowGlobal: true });
    made = set(made, b, {
      styleInnerShadow: true,
      styleInnerShadowGlobal: true,
    });
    made = set(made, a, { styleShadowAngle: -30 });
    expect(globalLightOf(made).angle).toBe(-30);
    expect(valuesOf(made, b).styleInnerShadowAngle).toBe(-30);
  });

  it('leaves an effect with its own light alone', () => {
    const { photo, boards } = twoBoards();
    const [a, b] = boards;
    let made = set(photo, a, { styleShadow: true, styleShadowGlobal: true });
    made = set(made, b, { styleShadow: true, styleShadowAngle: 10 });
    made = after(made, setGlobalLight(made, { angle: 0 }));
    expect(valuesOf(made, a).styleShadowAngle).toBe(0);
    expect(valuesOf(made, b).styleShadowAngle).toBe(10);
    // Its own angle turned: the light stays.
    made = set(made, b, { styleShadowAngle: 70 });
    expect(globalLightOf(made).angle).toBe(0);
  });

  it('wraps the angle, holds the altitude in range, and is one undo', () => {
    const edit = setGlobalLight(EMPTY, { angle: 270, altitude: 120 });
    expect(edit?.result).toEqual({ angle: -90, altitude: 90 });
    expect(edit?.key).toBe('global-light');
    expect(setGlobalLight(EMPTY, { angle: 120 })).toBeNull();
  });

  it('is kept with the document', () => {
    const lit = after(EMPTY, setGlobalLight(EMPTY, { angle: 60 }));
    const read = readDocument(JSON.parse(JSON.stringify(savedDocument(lit))));
    expect(globalLightOf(read)).toEqual({ angle: 60, altitude: 30 });
    // Back to the default: nothing kept.
    const back = after(lit, setGlobalLight(lit, { angle: 120 }));
    expect(back.layout).toBeUndefined();
  });
});
