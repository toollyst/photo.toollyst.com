import { describe, expect, it } from 'vitest';

import {
  addSwatch,
  applyGraphicStyle,
  applySwatch,
  changeSwatch,
  defineGraphicStyle,
  type Element,
  elementAssets,
  elementFile,
  elementOf,
  followLibrary,
  leaveLibrary,
  libraryEntries,
  libraryMark,
  libraryPart,
  libraryUpdates,
  type PhotoDocument,
  placeElement,
  readDocument,
  readElement,
  type SharedItems,
  savedDocument,
  saveToLibrary,
  takeFromLibrary,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/*
 * What a photo took from the shared library, when the library's is made
 * anew: said once, followed when asked, left when not.
 */

const FRAME = { width: 800, height: 600 };

/** A shape with a swatch and a look on it, both kept in a library, taken into another photo. */
function taken() {
  const from = after(
    EMPTY,
    addSwatch(EMPTY, { name: 'Brand', color: '#ff0000', global: true }),
  );
  const styled = layered(from, 'layer:shape', {
    values: { shape: 'rect', fill: '#123456', strokeWidth: 6 },
  });
  const defined = after(
    styled.photo,
    defineGraphicStyle(styled.photo, { from: styled.id, name: 'Look' }),
  );
  const kept = saveToLibrary({}, libraryPart(defined.library ?? {}));
  if (!kept) throw new Error('nothing kept');
  const { library } = kept;
  let photo = after(EMPTY, takeFromLibrary(EMPTY, library));
  const [swatch, look] = [
    photo.library?.swatches?.[0].id ?? '',
    photo.library?.graphicStyles?.[0].id ?? '',
  ];
  const a = layered(photo, 'layer:shape');
  const b = layered(a.photo, 'layer:shape');
  photo = after(b.photo, applySwatch(b.photo, [a.id], swatch, 'fill'));
  photo = after(photo, applyGraphicStyle(photo, [b.id], look));
  return { library, photo, swatch, look, a: a.id, b: b.id };
}

const changed = (library: SharedItems, fill = '#0000ff'): SharedItems => ({
  ...library,
  swatches: library.swatches?.map((each) => ({ ...each, color: fill })),
  graphicStyles: library.graphicStyles?.map((each) => ({
    ...each,
    style: { ...each.style, strokeWidth: 12 },
  })),
});

const step = (photo: PhotoDocument, id: string) =>
  photo.steps.find((each) => each.id === id)?.values;

describe('what came from the library', () => {
  it('is asked of once it is made anew there, not before', () => {
    const { library, photo } = taken();
    expect(libraryUpdates(photo, libraryEntries(library))).toEqual([]);
    expect(libraryUpdates(photo, [])).toEqual([]);
    const updates = libraryUpdates(photo, libraryEntries(changed(library)));
    expect(
      updates.map(({ kind, name, edited }) => [kind, name, edited]),
    ).toEqual([
      ['swatches', 'Brand', undefined],
      ['graphicStyles', 'Look', undefined],
    ]);
    // Read again from its file it still knows.
    const again = readDocument(
      JSON.parse(JSON.stringify(savedDocument(photo))),
    );
    expect(libraryUpdates(again, libraryEntries(changed(library)))).toEqual(
      updates,
    );
  });

  it('follows it when asked, with what follows it, as one undo', () => {
    const { library, photo, a, b } = taken();
    const now = changed(library);
    const updates = libraryUpdates(photo, libraryEntries(now));
    const made = followLibrary(photo, updates, { items: now }, FRAME);
    const next = after(photo, made);
    expect(step(next, a)?.fill).toBe('#0000ff');
    expect(step(next, b)?.strokeWidth).toBe(12);
    expect(step(next, b)?.fill).toBe('#123456');
    expect(libraryUpdates(next, libraryEntries(now))).toEqual([]);
    // Made anew again: asked again.
    expect(
      libraryUpdates(next, libraryEntries(changed(library, '#00ff00'))),
    ).toMatchObject([{ kind: 'swatches' }]);
  });

  it('left as it is, isn’t asked of again until it changes once more', () => {
    const { library, photo } = taken();
    const entries = libraryEntries(changed(library));
    const left = leaveLibrary(photo, libraryUpdates(photo, entries));
    expect(libraryUpdates(left, entries)).toEqual([]);
    expect(left.steps).toBe(photo.steps);
    expect(
      libraryUpdates(left, libraryEntries(changed(library, '#00ff00'))),
    ).toMatchObject([{ kind: 'swatches' }]);
  });

  it('says what was changed on the photo, which following undoes', () => {
    const { library, photo, swatch } = taken();
    const own = after(photo, changeSwatch(photo, swatch, { color: '#abcdef' }));
    const updates = libraryUpdates(own, libraryEntries(changed(library)));
    expect(updates[0]).toMatchObject({ kind: 'swatches', edited: true });
    expect(updates[1].edited).toBeUndefined();
  });

  it('is saved over the one it came from by another name', () => {
    const { library, photo, swatch } = taken();
    const own = after(
      photo,
      changeSwatch(photo, swatch, { color: '#abcdef', name: 'Brand 2' }),
    );
    const id = library.swatches?.[0].id ?? '';
    const saved = saveToLibrary(
      library,
      libraryPart(own.library ?? {}, [swatch]),
      id,
    );
    expect(saved?.ids).toEqual([id]);
    expect(saved?.library.swatches).toEqual([
      { id, name: 'Brand 2', color: '#abcdef', global: true },
    ]);
  });
});

describe('a layer of the library', () => {
  const element = (text: string): Element => {
    const word = layered(EMPTY, 'layer:text', {
      values: {
        text,
        position: 'free',
        placement: { x: 0.2, y: 0.2, width: 0.3, height: 0.1, rotation: 0 },
      },
    });
    const made = elementOf(word.photo, [word.id], 'Logo', FRAME);
    if ('problem' in made) throw new Error(made.problem);
    return made;
  };
  const inLibrary = (of: Element): SharedItems => ({
    elements: [
      {
        id: 'logo',
        name: 'Logo',
        style: {
          file: elementFile(of).id,
          picture: 'picture',
          assets: elementAssets(of),
          size: of.size,
        },
      },
    ],
  });

  it('follows it, its file with it, the picture of it left', () => {
    const [old, next] = [element('ONE'), element('TWO')];
    const files = Object.fromEntries(
      [old, next].map((each) => {
        const { id, text } = elementFile(each);
        return [id, text];
      }),
    );
    const was = elementFile(old).id;
    const place = placeElement(EMPTY, old, { id: 'logo', was }, FRAME);
    const photo = after(EMPTY, place);
    expect(libraryUpdates(photo, libraryEntries(inLibrary(old)))).toEqual([]);
    const now = inLibrary(next);
    const updates = libraryUpdates(photo, libraryEntries(now));
    expect(updates).toMatchObject([{ kind: 'elements', own: place.result }]);
    const elements = Object.fromEntries(
      Object.entries(files).flatMap(([id, text]) => {
        const read = readElement(text);
        return read ? [[id, read]] : [];
      }),
    );
    const file = new Blob(['next']);
    const made = followLibrary(
      photo,
      updates,
      {
        items: now,
        files: {
          assets: { [updates[0].mark]: file, picture: new Blob(['seen']) },
        },
        elements,
      },
      FRAME,
    );
    expect(made?.assets).toEqual({ [updates[0].mark]: file });
    const done = after(photo, made);
    expect(done.steps.map(({ values }) => values.text)).toContain('TWO');
    expect(libraryUpdates(done, libraryEntries(now))).toEqual([]);
    expect(libraryMark(now.elements?.[0])).not.toBe(
      libraryMark(inLibrary(old).elements?.[0]),
    );
  });

  it('is no file when it is damaged', () => {
    expect(readElement('{')).toBeNull();
    expect(readElement('{"steps":[]}')).toBeNull();
  });

  it('isn’t taken into a photo’s own swatches and styles', () => {
    expect(takeFromLibrary(EMPTY, inLibrary(element('ONE')))).toBeNull();
  });
});
