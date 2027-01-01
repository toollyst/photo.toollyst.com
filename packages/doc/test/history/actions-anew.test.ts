import type { FormValues, LensProfile } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  actionAssets,
  actionLooks,
  actionSetsLight,
  bakeFlow,
  bakeLayers,
  changeActionCommand,
  commandValues,
  type Edit,
  editStepProps,
  type FindPorts,
  foundBy,
  isFlowProblem,
  levelBy,
  lostCommands,
  moveActionCommand,
  type PhotoAction,
  type PhotoDocument,
  playAction,
  playFlow,
  type RecordedEdit,
  recordCommands,
  removeActionCommand,
  type Step,
  setEdges,
  setLensProfile,
  setPerspective,
  settleOn,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';
import { ovalFace } from '../photo/oval-face';

/*
 * An action on a photo unlike the one it was recorded on: what goes along
 * with a crop, what each photo is asked again, and what never leaves the
 * first (docs/build/items/S-44.md).
 */

const SIZE = { width: 600, height: 400 };

type Make = (photo: PhotoDocument) => Edit<unknown> | null;

/** Edits in a row as the store commits them, layers going along with a crop. */
function record(start: PhotoDocument, ...edits: Make[]) {
  let photo = start;
  const entries: RecordedEdit[] = [];
  for (const make of edits) {
    const edit = make(photo);
    if (!edit) throw new Error('nothing to do');
    const next = settleOn(photo, edit, SIZE);
    const { label, again } = edit;
    entries.push({ label, before: photo, after: next, again });
    photo = next;
  }
  return entries;
}

const action = (commands: PhotoAction['commands']): PhotoAction => ({
  id: 'a',
  name: 'A',
  commands,
});

let count = 0;
const step = (toolId: string, values: FormValues): Step => ({
  id: `s${++count}`,
  toolId,
  values,
  enabled: true,
});

const valuesOf = (photo: PhotoDocument | null, toolId: string) =>
  photo?.steps.find((each) => each.toolId === toolId)?.values;

/** An own step put on, as its first slider does. */
const put =
  (toolId: string, values: FormValues): Make =>
  (photo) => ({
    label: `Add ${toolId}`,
    steps: [step(toolId, values), ...photo.steps],
    selection: photo.selection,
    result: undefined,
  });

const never = async () => {
  throw new Error('not asked');
};
const PORTS: FindPorts = {
  measure: never,
  cameraData: never,
  answer: never,
  bake: never,
  lean: never,
  gathered: never,
  profile: never,
  lies: never,
  pixels: never,
  dust: never,
  faces: never,
  focal35: never,
};

describe('with a crop', () => {
  const crop = put('layer:crop', {
    area: { x: 0.5, y: 0, width: 0.5, height: 1 },
  });

  it('what a photo has goes along by its own place, not the first photo’s', () => {
    const at = (x: number) =>
      layered(EMPTY, 'layer:shape', {
        values: {
          placement: { x, y: 0.4, width: 0.1, height: 0.1, rotation: 0 },
        },
      }).photo;
    const [command] = recordCommands(record(at(0.6), crop), { size: SIZE });
    // Only the crop: the shape went along by itself.
    expect(command.canvas?.changed).toHaveLength(1);
    expect(command.changed).toBeUndefined();
    const edit = playAction(at(0.8), { commands: [command] }, { size: SIZE });
    const done = settleOn(at(0.8), edit as Edit<unknown>, SIZE);
    const place = valuesOf(done, 'layer:shape')?.placement as { x: number };
    expect(place.x).toBeCloseTo((0.8 - 0.5) / 0.5, 5);
  });

  it('sets the crop a photo has already', () => {
    const [command] = recordCommands(record(EMPTY, crop), { size: SIZE });
    const had = after(
      EMPTY,
      put('layer:crop', { area: { x: 0, y: 0, width: 0.3, height: 0.3 } })(
        EMPTY,
      ),
    );
    const done = after(had, playAction(had, { commands: [command] }));
    const crops = done.steps.filter((each) => each.toolId === 'layer:crop');
    expect(crops).toHaveLength(1);
    expect(crops[0].values.area).toMatchObject({ x: 0.5, width: 0.5 });
  });
});

describe('the first photo’s pixels', () => {
  const pixels = {
    parts: [{ op: 'add', shape: { kind: 'pixels', asset: 'mask-1' } }],
    feather: 0,
    invert: false,
  };

  it('are known in a mask put on a layer the photo had', () => {
    const had = layered(EMPTY, 'layer:adjust');
    const commands = recordCommands(
      record(had.photo, (photo) =>
        editStepProps(photo, had.id, [
          ['layer.mask', 'area'],
          ['layer.maskSelection', pixels],
        ]),
      ),
    );
    expect(commands[0].pixels).toBe(true);
  });

  it('what was found in it goes as what was looked for', () => {
    const had = layered(EMPTY, 'layer:adjust');
    const found = {
      ...pixels,
      parts: [
        {
          op: 'add',
          shape: { kind: 'pixels', asset: 'mask-1', found: { kind: 'sky' } },
        },
      ],
    };
    const [command] = recordCommands(
      record(had.photo, (photo) =>
        editStepProps(photo, had.id, [
          ['layer.mask', 'area'],
          ['layer.maskSelection', found],
        ]),
      ),
    );
    expect(command.pixels).toBeUndefined();
    expect(JSON.stringify(command)).not.toContain('mask-1');
    expect(JSON.stringify(command)).toContain('"sky"');
  });

  it('a logo brought to it and a LUT go along, kept with the action', () => {
    const logo: Make = (photo) => ({
      ...diff(
        layered(photo, 'layer:bitmap', { values: { asset: 'logo' } }).photo,
      ),
      label: 'Place',
    });
    const lut = put('layer:lut', { lut: { name: 'Film', asset: 'lut-9' } });
    const isBrought = (id: string) => id === 'logo';
    const commands = recordCommands(record(EMPTY, logo, lut), { isBrought });
    expect(commands.map(({ pixels }) => pixels)).toEqual([
      undefined,
      undefined,
    ]);
    expect(actionAssets({ commands }).sort()).toEqual(['logo', 'lut-9']);
    const [mine] = recordCommands(record(EMPTY, logo));
    expect(mine.pixels).toBe(true);
    expect(actionAssets({ commands: [mine] })).toEqual([]);
  });
});

describe('a RAW’s light', () => {
  const raw = (values: FormValues = {}): PhotoDocument => ({
    ...EMPTY,
    steps: [step('layer:raw', { linear: 'x', ...values })],
  });

  it('is set on its camera data by an action of a JPEG, and the other way', () => {
    const commands = recordCommands(
      record(EMPTY, put('layer:adjust', { exposure: 20, temperature: 10 })),
    );
    expect(actionSetsLight({ commands })).toBe(true);
    const done = after(raw(), playAction(raw(), { commands }));
    expect(valuesOf(done, 'layer:raw')).toMatchObject({
      linear: 'x',
      exposure: 1,
      temperature: 10,
    });
    expect(valuesOf(done, 'layer:adjust')).toBeUndefined();

    const own = raw();
    const back = recordCommands(
      record(own, (photo) =>
        editStepProps(photo, own.steps[0].id, [['layer.exposure', -2]]),
      ),
    );
    expect(back[0].pixels).toBeUndefined();
    const jpeg = after(EMPTY, playAction(EMPTY, { commands: back }));
    expect(valuesOf(jpeg, 'layer:adjust')?.exposure).toBe(-40);
  });
});

describe('what was worked out from the photo', () => {
  /** A photo whose horizon leans by `lean`. */
  const leans = (lean: number | null): FindPorts => ({
    ...PORTS,
    lean: async () => lean,
  });
  const straightened = recordCommands(
    record(EMPTY, (photo) => levelBy(photo, 3)),
    { size: SIZE },
  );

  it('is worked out from each again, and told where it isn’t there', async () => {
    expect(actionLooks({ commands: straightened })).toBe(true);
    const on = { size: SIZE };
    const edit = await playFlow(
      EMPTY,
      { commands: straightened },
      leans(-1.5),
      on,
    );
    expect(valuesOf(after(EMPTY, edit), 'layer:transform')?.angle).toBe(1.5);
    const text = recordCommands(
      record(EMPTY, (photo) => ({
        ...diff(layered(photo, 'layer:text').photo),
        label: 'Text',
      })),
    );
    const none = await playFlow(
      EMPTY,
      { commands: [...straightened, ...text] },
      leans(null),
      on,
    );
    expect(none?.result).toEqual({
      played: 1,
      skipped: [{ label: 'Straighten', why: 'unfound' }],
    });
  });

  it('its lens, its walls and what is in focus are each photo’s own', async () => {
    const lens = (name: string): LensProfile => ({
      name,
      distortion: [0, -0.05, 0, 0],
      red: [1, 0, 0],
      blue: [1, 0, 0],
      vignetting: [-0.3, 0, 0],
    });
    const recorded = recordCommands(
      record(
        EMPTY,
        (photo) =>
          foundBy(setLensProfile(photo, lens('First'), { distortion: 80 }), {
            find: 'lens',
            distortion: 80,
          }),
        (photo) =>
          foundBy(
            setPerspective(photo, {
              rotate: 0,
              vertical: 40,
              horizontal: 0,
              upright: 'off',
              guides: [],
            }),
            { find: 'perspective', by: 'vertical' },
          ),
        put('layer:blur', { method: 'depth', focalDepth: 12 }),
      ),
      { size: SIZE },
    );
    const nearer = Float32Array.from({ length: 64 }, () => 70);
    const ports = (name: string | null): FindPorts => ({
      ...PORTS,
      profile: async () => (name ? lens(name) : null),
      gathered: async () => ({
        upright: { turn: 0, kv: 0.12, kh: 0 },
        full: null,
      }),
      answer: async () => ({
        kind: 'depth',
        map: { width: 8, height: 8, data: nearer },
      }),
    });
    const on = { size: SIZE };
    const edit = await playFlow(
      EMPTY,
      { commands: recorded },
      ports('Second'),
      on,
    );
    const done = after(EMPTY, edit);
    expect(edit?.result.skipped).toEqual([]);
    const own = valuesOf(done, 'layer:lens-correction');
    expect(own?.profile).toMatchObject({ name: 'Second' });
    expect(own?.profileDistortion).toBe(80);
    expect(Number(own?.vertical)).toBeGreaterThan(5);
    expect(Number(own?.vertical)).toBeLessThan(30);
    expect(valuesOf(done, 'layer:blur')?.focalDepth).toBeCloseTo(70, 0);

    const none = await playFlow(EMPTY, { commands: recorded }, ports(null), on);
    expect(none?.result.skipped).toMatchObject([{ why: 'unfound' }]);
    expect(
      valuesOf(after(EMPTY, none), 'layer:lens-correction')?.profile,
    ).not.toMatchObject({ name: 'First' });
  });

  it('the edges a wide lens stretched are fitted to its own faces', async () => {
    const recorded = recordCommands(
      record(EMPTY, (photo) => setEdges(photo, 20)),
      { size: SIZE },
    );
    // One at the end of the row, taken wider than the first.
    const ports = (faces: number[][]): FindPorts => ({
      ...PORTS,
      faces: async () => faces,
      focal35: async () => 14,
    });
    const play = (faces: number[][]) =>
      playFlow(EMPTY, { commands: recorded }, ports(faces), { size: SIZE });
    const amount = (edit: Awaited<ReturnType<typeof play>>) =>
      valuesOf(after(EMPTY, edit), 'layer:lens-correction')?.projection;
    expect(Number(amount(await play([ovalFace(0.92, 0.5)])))).toBeGreaterThan(
      50,
    );
    expect(amount(await play([ovalFace(0.5, 0.5)]))).toBeUndefined();
  });

  it('or, asked for so, is as it was on the first', async () => {
    const same = changeActionCommand(action(straightened), 0, { anew: false });
    if (!same) throw new Error('not changed');
    expect(actionLooks(same)).toBe(false);
    const edit = await playFlow(EMPTY, same, PORTS, { size: SIZE });
    expect(valuesOf(after(EMPTY, edit), 'layer:transform')?.angle).toBe(-3);
    expect(
      changeActionCommand(same, 0, { anew: true })?.commands[0].again,
    ).toEqual({ find: 'level' });
  });
});

describe('layers made pixels', () => {
  const baked = (assetId: string) => ({
    assetId,
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
  });
  const ports = (asset: string): FindPorts => ({
    ...PORTS,
    bake: async (plan) => ({ ...baked(asset), plan }),
  });

  it('are made of the photo it plays on, and what changes them after follows', async () => {
    const start = layered(EMPTY, 'layer:text').photo;
    const flow = await bakeFlow(start, { kind: 'stamp' }, ports('first'));
    if (isFlowProblem(flow)) throw new Error('nothing to stamp');
    const stamped = (photo: PhotoDocument) => flow.make(photo, []);
    let id = '';
    const entries = record(start, stamped, (photo) => {
      id = photo.steps.findLast((each) => each.toolId === 'layer:bitmap')
        ?.id as string;
      return editStepProps(photo, id, [['layer.opacity', 40]]);
    });
    const commands = recordCommands(entries);
    expect(JSON.stringify(commands)).not.toContain('first');
    expect(commands[0].pixels).toBeUndefined();
    expect(commandValues(commands[0])).toBeNull();
    const edit = await playFlow(EMPTY, { commands }, ports('mine'));
    expect(edit?.result.skipped).toEqual([]);
    expect(valuesOf(after(EMPTY, edit), 'layer:bitmap')).toMatchObject({
      asset: 'mine',
      opacity: 40,
    });
    // Without a look at the photo it can't be made.
    expect(playAction(EMPTY, { commands })).toBeNull();
    expect(bakeLayers).toBeDefined();
  });
});

describe('changing an action', () => {
  const texts = () => {
    let id = '';
    return recordCommands(
      record(
        EMPTY,
        (photo) => {
          const made = layered(photo, 'layer:text');
          id = made.id;
          return { ...diff(made.photo), label: 'Add Text' };
        },
        (photo) => editStepProps(photo, id, [['layer.text', 'Sold']]),
        put('layer:adjust', { exposure: 10 }),
      ),
    );
  };

  it('its commands change places and go; what has nothing left to change is told', () => {
    const made = action(texts());
    expect(lostCommands(made).size).toBe(0);
    const moved = moveActionCommand(made, 1, 0);
    expect(moved?.commands.map(({ label }) => label)[1]).toBe('Add Text');
    expect([...lostCommands(moved ?? made)]).toEqual([0]);
    const off = changeActionCommand(made, 0, { on: false });
    expect([...lostCommands(off ?? made)]).toEqual([1]);
    const without = removeActionCommand(made, 0);
    expect(without?.commands).toHaveLength(2);
    expect([...lostCommands(without ?? made)]).toEqual([0]);
    expect(moveActionCommand(made, 0, 9)).toBeNull();
    const last = action(made.commands.slice(0, 1));
    expect(removeActionCommand(last, 0)).toBeNull();
  });

  it('what went over all there was goes over all there is, in whichever order it is played', () => {
    const over = (id: string) => (photo: PhotoDocument) =>
      diff({
        ...photo,
        steps: [...photo.steps, { ...step('layer:fill', { color: id }) }],
      });
    const made = action(
      recordCommands(record(EMPTY, over('dark'), over('light'))),
    );
    const names = (photo: PhotoDocument | null) =>
      photo?.steps.map(({ values, toolId }) => values.color ?? toolId);
    // Not under what the other photo has of its own.
    const titled = {
      ...EMPTY,
      steps: [step('layer:adjust', { exposure: 5 }), step('layer:text', {})],
    };
    expect(names(after(titled, playAction(titled, made)))).toEqual([
      'layer:adjust',
      'layer:text',
      'dark',
      'light',
    ]);
    const moved = moveActionCommand(made, 1, 0) ?? made;
    expect(names(after(EMPTY, playAction(EMPTY, moved)))).toEqual([
      'light',
      'dark',
    ]);
  });

  it('the values of a command are those it sets', () => {
    const made = action(texts());
    expect(commandValues(made.commands[0])).toMatchObject({
      toolId: 'layer:text',
      all: true,
    });
    expect(commandValues(made.commands[1])).toEqual({
      toolId: 'layer:text',
      values: { text: 'Sold' },
      all: false,
    });
    const brighter = changeActionCommand(made, 2, { values: { exposure: 55 } });
    const done = after(EMPTY, playAction(EMPTY, brighter ?? made));
    expect(valuesOf(done, 'layer:adjust')?.exposure).toBe(55);
  });
});

function diff(photo: PhotoDocument): Edit<unknown> {
  const { steps, groups, selection } = photo;
  return { label: '', steps, groups, selection, result: undefined };
}
