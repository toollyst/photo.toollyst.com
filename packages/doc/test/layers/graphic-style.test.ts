import { describe, expect, it } from 'vitest';

import {
  applyGraphicStyle,
  changeGraphicStyle,
  defineGraphicStyle,
  graphicStylesOf,
  type PhotoDocument,
  readDocument,
  savedDocument,
  unlinkGraphicStyle,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const valuesOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values ?? {};

describe('graphic styles', () => {
  const first = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      stroke: '#222222',
      strokeWidth: 3,
      dash: 'dashed',
      opacity: 80,
    },
  });
  const second = layered(first.photo, 'layer:shape', {
    values: { shape: 'ellipse', fill: '#00ff00', cap: 'square' },
  });
  const text = layered(second.photo, 'layer:text', {
    values: { text: 'Hi', color: '#0000ff', shadow: true },
  });
  const photo = text.photo;

  it('keeps a layer’s look by name', () => {
    const edit = defineGraphicStyle(photo, { from: first.id, name: 'Alert' });
    const made = after(photo, edit);
    const [style] = graphicStylesOf(made);
    expect(style).toMatchObject({
      name: 'Alert',
      style: {
        fill: '#ff0000',
        stroke: '#222222',
        strokeWidth: 3,
        dash: 'dashed',
        opacity: 80,
      },
    });
    // Not its shape or place.
    expect(style.style).not.toHaveProperty('shape');
    expect(style.style).not.toHaveProperty('placement');
    expect(made.steps.find((step) => step.id === first.id)?.graphicStyle).toBe(
      style.id,
    );
    expect(defineGraphicStyle(photo, { from: 'nothing' })).toBeNull();
  });

  it('puts the whole look on others; text takes the fill as its color', () => {
    const made = after(photo, defineGraphicStyle(photo, { from: first.id }));
    const [{ id }] = graphicStylesOf(made);
    const applied = after(
      made,
      applyGraphicStyle(made, [second.id, text.id], id),
    );
    expect(valuesOf(applied, second.id)).toMatchObject({
      shape: 'ellipse',
      fill: '#ff0000',
      stroke: '#222222',
      dash: 'dashed',
      opacity: 80,
      // The style's ends (the first's), not its own square ones.
      cap: 'round',
    });
    expect(valuesOf(applied, text.id)).toMatchObject({
      text: 'Hi',
      color: '#ff0000',
      opacity: 80,
      // A shape's look has no text shadow: back to none.
      shadow: false,
    });
    // Merged: only what the style says, and it follows nothing.
    const merged = after(
      made,
      applyGraphicStyle(made, [text.id], id, { merge: true }),
    );
    expect(valuesOf(merged, text.id)).toMatchObject({
      color: '#ff0000',
      shadow: true,
    });
    expect(
      merged.steps.find((step) => step.id === text.id)?.graphicStyle,
    ).toBeUndefined();
  });

  it('redefined, its layers change where they still are as it was', () => {
    const made = after(photo, defineGraphicStyle(photo, { from: first.id }));
    const [{ id }] = graphicStylesOf(made);
    const applied = after(made, applyGraphicStyle(made, [second.id], id));
    // A setting changed by hand on the second: an override.
    const touched: PhotoDocument = {
      ...applied,
      steps: applied.steps.map((step) =>
        step.id === second.id
          ? { ...step, values: { ...step.values, strokeWidth: 9 } }
          : step,
      ),
    };
    // The first changes, and the style is redefined from it.
    const changed: PhotoDocument = {
      ...touched,
      steps: touched.steps.map((step) =>
        step.id === first.id
          ? {
              ...step,
              values: { ...step.values, fill: '#ffff00', strokeWidth: 5 },
            }
          : step,
      ),
    };
    const redefined = after(
      changed,
      defineGraphicStyle(changed, { from: first.id, id }),
    );
    expect(valuesOf(redefined, second.id)).toMatchObject({
      fill: '#ffff00',
      strokeWidth: 9,
    });
  });

  it('breaks a link, renames, deletes; kept with the document', () => {
    const made = after(photo, defineGraphicStyle(photo, { from: first.id }));
    const [{ id }] = graphicStylesOf(made);
    const unlinked = after(made, unlinkGraphicStyle(made, [first.id]));
    expect(
      unlinked.steps.find((step) => step.id === first.id)?.graphicStyle,
    ).toBeUndefined();
    expect(unlinkGraphicStyle(unlinked, [first.id])).toBeNull();
    const renamed = after(made, changeGraphicStyle(made, id, { name: 'Warn' }));
    expect(graphicStylesOf(renamed)[0].name).toBe('Warn');
    const read = readDocument(
      JSON.parse(JSON.stringify(savedDocument(renamed))),
    );
    expect(graphicStylesOf(read)[0]).toMatchObject({
      name: 'Warn',
      style: { fill: '#ff0000' },
    });
    expect(read.steps.find((step) => step.id === first.id)?.graphicStyle).toBe(
      id,
    );
    const gone = after(renamed, changeGraphicStyle(renamed, id, null));
    expect(graphicStylesOf(gone)).toEqual([]);
    expect(valuesOf(gone, first.id).fill).toBe('#ff0000');
  });
});
