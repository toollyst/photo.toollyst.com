import { describe, expect, it } from 'vitest';

import {
  duplicateLayers,
  editStepProp,
  groupIntoBoard,
  isStepOn,
  jobsOf,
  layerName,
  lockLayers,
  markLayers,
  markOf,
  mixLayers,
  mixOfLayer,
  nameLayer,
  onlyPicture,
  type PhotoDocument,
  removeLayers,
  showLayers,
  shownAs,
  shownNow,
  showOnly,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const thing = (photo: PhotoDocument, name: string) =>
  layered(photo, 'layer:shape', { name });
const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error('gone');
  return step;
};
const layerOf = (photo: PhotoDocument, id: string) =>
  stepOf(photo, id).groupId ?? '';
const shown = (photo: PhotoDocument, ids: string[]) =>
  ids.map((id) => isStepOn(photo, stepOf(photo, id)));

function three() {
  const a = thing(EMPTY, 'A');
  const b = thing(a.photo, 'B');
  const c = thing(b.photo, 'C');
  return { photo: c.photo, ids: [a.id, b.id, c.id] };
}

describe('several layers at once, as one edit', () => {
  it('hides them all while any shows, and shows them all', () => {
    const { photo, ids } = three();
    const one = after(photo, showLayers(photo, [ids[0]]));
    expect(shown(one, ids)).toEqual([false, true, true]);
    const off = after(one, showLayers(one, ids.slice(0, 2)));
    expect(shown(off, ids)).toEqual([false, false, true]);
    const edit = showLayers(off, ids.slice(0, 2));
    expect(edit?.label).toBe('Show 2 layers');
    expect(shown(after(off, edit), ids)).toEqual([true, true, true]);
    expect(showLayers(photo, ids, true)).toBeNull();
  });

  it('locks them, and leaves locked ones where they are', () => {
    const { photo, ids } = three();
    const locked = after(photo, lockLayers(photo, [ids[0]]));
    expect(locked.groups[layerOf(locked, ids[0])].locked).toBe(true);
    const gone = after(locked, removeLayers(locked, ids));
    expect(gone.steps.some((step) => step.id === ids[0])).toBe(true);
    expect(Object.keys(gone.groups)).toHaveLength(1);
    expect(removeLayers(locked, [ids[0]])).toBeNull();
    const free = after(locked, lockLayers(locked, [ids[0]]));
    expect('locked' in free.groups[layerOf(free, ids[0])]).toBe(false);
  });

  it('copies each right over its own', () => {
    const { photo, ids } = three();
    const edit = duplicateLayers(photo, [ids[0], ids[1]]);
    const copied = after(photo, edit);
    expect(edit?.result).toHaveLength(2);
    expect(
      copied.steps
        .filter((step) => step.toolId === 'layer:shape')
        .map((step) => copied.groups[step.groupId ?? ''].name),
    ).toEqual(['A', 'A copy', 'B', 'B copy', 'C']);
  });

  it('shows only one, and the others as they were', () => {
    const { photo, ids } = three();
    const off = after(photo, showLayers(photo, [ids[1]]));
    const before = shownNow(off);
    const only = after(off, showOnly(off, [ids[0]]));
    expect(shown(only, ids)).toEqual([true, false, false]);
    expect(showOnly(only, [ids[0]])).toBeNull();
    expect(shown(after(only, shownAs(only, before)), ids)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('shows only one in a group with what it is in', () => {
    const { photo, ids } = three();
    const grouped = after(photo, groupIntoBoard(photo, ids.slice(0, 2), 'G'));
    const only = after(grouped, showOnly(grouped, [ids[0]]));
    expect(shown(only, ids)).toEqual([true, false, false]);
  });
});

describe('only some layers, to look at', () => {
  it('over the photo with its own settings, or by themselves', () => {
    const own = layered(EMPTY, 'layer:adjust', { values: { exposure: 1 } });
    const a = thing(own.photo, 'A');
    const b = thing(a.photo, 'B');
    const { document, alone } = onlyPicture(b.photo, [a.id]);
    const on = (id: string) =>
      isStepOn(document, stepOf({ ...b.photo, ...document }, id));
    expect([own.id, a.id, b.id].map(on)).toEqual([true, true, false]);
    const drawn = alone?.filter(({ enabled }) => enabled) ?? [];
    expect(drawn.map(({ id }) => id)).toContain(a.id);
    expect(drawn.map(({ id }) => id)).not.toContain(b.id);
    expect(alone?.some(({ id }) => id === own.id)).toBe(false);
    // The photo is as it was.
    expect(shown(b.photo, [a.id, b.id])).toEqual([true, true]);
    // A correction by itself draws nothing.
    expect(onlyPicture(b.photo, [own.id]).alone).toBeNull();
  });
});

describe('how layers are laid', () => {
  it('sets several alike', () => {
    const { photo, ids } = three();
    const mixed = after(photo, mixLayers(photo, ids, { opacity: 40 }));
    expect(ids.map((id) => mixOfLayer(mixed, id)?.opacity)).toEqual([
      40, 40, 40,
    ]);
    expect(mixLayers(mixed, ids, { opacity: 40 })).toBeNull();
  });

  it('is in one place: where the layer has its own, there', () => {
    const { photo, ids } = three();
    const own = photo.steps.find(
      (step) => step.groupId === layerOf(photo, ids[0]),
    );
    const halved = after(
      after(photo, editStepProp(photo, own?.id ?? '', 'layer.opacity', 50)),
      editStepProp(
        after(photo, editStepProp(photo, own?.id ?? '', 'layer.opacity', 50)),
        ids[0],
        'layer.opacity',
        50,
      ),
    );
    expect(mixOfLayer(halved, ids[0])).toEqual({
      opacity: 25,
      blend: 'source-over',
    });
    const set = after(halved, mixLayers(halved, [ids[0]], { opacity: 60 }));
    expect(mixOfLayer(set, ids[0])?.opacity).toBe(60);
    const multiplied = after(
      set,
      mixLayers(set, [ids[0]], { blend: 'multiply' }),
    );
    expect(jobsOf(multiplied)[0].layers[0].props.blend).toBe('multiply');
  });
});

describe('names and marks', () => {
  it('names a layer by the thing on it, and a thing among others by itself', () => {
    const { photo, ids } = three();
    const named = after(photo, nameLayer(photo, ids[0], '  Logo '));
    expect(layerName(named, stepOf(named, ids[0]))).toBe('Logo');
    const two = layered(photo, 'layer:text', { onSelected: true });
    const title = after(two.photo, nameLayer(two.photo, two.id, 'Title'));
    expect(layerName(title, stepOf(title, two.id))).toBe('Title');
    // With nothing it is what it is again.
    const back = after(title, nameLayer(title, two.id, ''));
    expect(layerName(back, stepOf(back, two.id))).toBe('Text');
    expect('name' in stepOf(back, two.id)).toBe(false);
    expect(nameLayer(back, two.id, '')).toBeNull();
    const plain = after(named, nameLayer(named, ids[0], ' '));
    expect(layerName(plain, stepOf(plain, ids[0]))).toBe('Shape');
  });

  it('marks them with a color, and takes it off', () => {
    const { photo, ids } = three();
    const marked = after(photo, markLayers(photo, ids, 'violet'));
    expect(markOf(marked, layerOf(marked, ids[2]))).toBe('violet');
    const off = after(marked, markLayers(marked, ids, null));
    expect('mark' in off.groups[layerOf(off, ids[0])]).toBe(false);
  });
});
