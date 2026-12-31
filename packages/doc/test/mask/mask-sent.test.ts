import type { Area, AreaShape, FormValues } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  applyDevelopPreset,
  carriedChanges,
  carryChanges,
  copySteps,
  developPresetOf,
  duplicate,
  type PhotoDocument,
  playAction,
  recordCommands,
  type Step,
  syncSettings,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/*
 * What goes to another photo of a mask found in this one, and of a cutout
 * gone over by hand: copied to all, synced, carried as it changes, kept in a
 * preset, recorded in an action.
 */

const step = (
  id: string,
  kind: string,
  values: FormValues = {},
  more: Partial<Step> = {},
): Step => ({ id, toolId: `layer:${kind}`, enabled: true, values, ...more });

const photo = (
  steps: Step[],
  groups: PhotoDocument['groups'] = {},
): PhotoDocument => ({ ...EMPTY, steps, groups });

const area = (...parts: Area['parts']): Area => ({
  parts,
  feather: 0,
  invert: false,
});

const found = (what: AreaShape, asset = 'this-photo'): AreaShape => ({
  kind: 'pixels',
  asset,
  found: what,
});

const add = (shape: AreaShape) => ({ op: 'add' as const, shape });

const mask = (value: Area): FormValues => ({
  mask: 'area',
  maskSelection: value,
  maskFeather: 0,
});

/** Whether anything of the photo's own pixels is in it. */
const holdsPixels = (steps: Step[]) =>
  JSON.stringify(steps).includes('this-photo');

const cutouts = ({ steps }: PhotoDocument) =>
  steps.filter(({ toolId }) => toolId === 'layer:cutout');

/** A mask of the sky found, its edge refined and drawn. */
const refinedSky = (): FormValues =>
  mask(
    area({
      op: 'add',
      shape: {
        kind: 'area',
        area: {
          ...area(add(found({ kind: 'sky' }))),
          modify: [
            {
              kind: 'edge',
              specks: 0,
              even: 0,
              radius: 1,
              contrast: 0,
              move: 0,
            },
          ],
        },
        drawn: { of: 'x', shape: { kind: 'pixels', asset: 'this-photo-2' } },
      },
    }),
  );

/** The four ways a photo's settings go to another. */
const WAYS: Record<
  string,
  (from: PhotoDocument, to: PhotoDocument) => PhotoDocument
> = {
  'copied to all': (from, to) => after(to, copySteps(from, 'a', to)),
  synced: (from, to) =>
    after(to, syncSettings(to, from, ['masks', 'effects', 'layers'], 'a')),
  'kept in a preset': (from, to) => {
    const preset = developPresetOf(from, { name: 'a' });
    const kept = preset && JSON.parse(JSON.stringify(preset));
    return after(to, applyDevelopPreset(to, kept));
  },
  'recorded in an action': (from, to) => {
    const commands = recordCommands([
      { label: 'made', before: photo([]), after: from },
    ]);
    return after(to, playAction(to, { commands }));
  },
};

describe('what was found in a photo, on another', () => {
  it.each(Object.entries(WAYS))(
    'is looked for again there, its edge refined again: %s',
    (_, send) => {
      const from = photo([
        step('dark', 'adjust', { brightness: -30, ...refinedSky() }),
      ]);
      const to = send(from, photo([]));
      expect(to.steps).toHaveLength(1);
      expect(holdsPixels(to.steps)).toBe(false);
      expect(to.steps[0].values.maskSelection).toMatchObject({
        parts: [
          {
            shape: {
              kind: 'area',
              area: {
                parts: [{ shape: { kind: 'sky' } }],
                modify: [{ radius: 1 }],
              },
            },
          },
        ],
      });
    },
  );

  it('is on a layer that starts as what is under it, and on one passing through; not on a thing or in what is laid with one', () => {
    const subject = () => mask(area(add(found({ kind: 'subject' }))));
    const own = () =>
      mask(area(add(found({ kind: 'subject', from: 'picture' }))));
    const from = photo(
      [
        step('blurred', 'board', subject(), { groupId: 'adjusts' }),
        step('blur', 'blur', {}, { groupId: 'adjusts' }),
        step('through', 'board', {}, { groupId: 'passes' }),
        step('lit', 'adjust', subject(), { groupId: 'passes' }),
        step('titles', 'board', subject(), { groupId: 'both' }),
        step('title', 'text', {}, { groupId: 'both' }),
        step('box', 'shape', {}, { groupId: 'both' }),
        step('logo-board', 'board', {}, { groupId: 'logo' }),
        step('logo-box', 'shape', subject(), { groupId: 'logo' }),
        step('logo-light', 'adjust', subject(), { groupId: 'logo' }),
        step('placed-board', 'board', own(), { groupId: 'placed' }),
        step('picture', 'bitmap', {}, { groupId: 'placed' }),
      ],
      {
        adjusts: {
          id: 'adjusts',
          name: 'Blur',
          enabled: true,
          board: true,
          adjusts: true,
        },
        passes: {
          id: 'passes',
          name: 'Through',
          enabled: true,
          board: true,
          passThrough: true,
        },
        both: { id: 'both', name: 'Titles', enabled: true, board: true },
        logo: { id: 'logo', name: 'Logo', enabled: true, board: true },
        placed: { id: 'placed', name: 'Placed', enabled: true, board: true },
      },
    );
    for (const way of ['copied to all', 'synced', 'recorded in an action']) {
      const steps =
        way === 'recorded in an action'
          ? (
              recordCommands([
                { label: 'made', before: photo([]), after: from },
              ])[0].added ?? []
            ).map((each) => each.step)
          : WAYS[way](from, photo([])).steps;
      const shapeOf = (index: number) =>
        (steps[index]?.values.maskSelection as Area | undefined)?.parts[0].shape
          .kind;
      const at = (tool: string, nth = 0) =>
        steps.findIndex(
          (each, index) =>
            each.toolId === `layer:${tool}` &&
            steps.slice(0, index).filter(({ toolId }) => toolId === each.toolId)
              .length === nth,
        );
      expect([way, shapeOf(at('board', 0))]).toEqual([way, 'subject']);
      expect([way, shapeOf(at('adjust', 0))]).toEqual([way, 'subject']);
      expect([way, shapeOf(at('board', 2))]).toEqual([way, 'subject']);
      expect([way, shapeOf(at('shape', 1))]).toEqual([way, 'pixels']);
      expect([way, shapeOf(at('adjust', 1))]).toEqual([way, 'pixels']);
      expect([way, shapeOf(at('board', 4))]).toEqual([way, 'pixels']);
    }
  });

  it('is no change to carry when it is only found again', () => {
    const with_ = (asset: string) =>
      photo([
        step('dark', 'adjust', {
          brightness: -30,
          ...mask(area(add(found({ kind: 'sky' }, asset)))),
        }),
      ]);
    expect(carriedChanges(with_('one'), with_('two'))).toEqual([]);
  });
});

/** Cutouts gone over by hand, by what they keep. */
const KEPT: Record<string, { keep: Area; goes: boolean }> = {
  'the subject, painted on': {
    goes: true,
    keep: area(add(found({ kind: 'subject' })), {
      op: 'add',
      shape: {
        kind: 'paint',
        over: true,
        strokes: [{ erase: false, size: 3, points: [0.5, 0.5] }],
      },
    }),
  },
  'the subject, its edge refined': {
    goes: true,
    keep: area(
      add({
        kind: 'area',
        area: {
          ...area(add(found({ kind: 'subject' }))),
          modify: [
            {
              kind: 'edge',
              specks: 0,
              even: 0,
              radius: 1,
              contrast: 0,
              move: 0,
            },
          ],
        },
      }),
    ),
  },
  'the subject switched off': {
    goes: false,
    keep: {
      ...area(
        { ...add(found({ kind: 'subject' })), off: true },
        add({
          kind: 'paint',
          over: true,
          strokes: [{ erase: false, size: 3, points: [0.5, 0.5] }],
        }),
      ),
    },
  },
  'a thing pressed on': {
    goes: false,
    keep: area(
      add(
        found({
          kind: 'object',
          at: { x: 0.5, y: 0.5 },
          rect: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
        }),
      ),
    ),
  },
};

const vignette = () => step('dim', 'vignette', { amount: 40 });

describe('a cutout gone over by hand, and the other photo’s own', () => {
  const theirs = (keep?: Area) =>
    photo([
      step('theirs', 'cutout', {
        background: 'transparent',
        ...(keep ? { keep, fringe: 60 } : {}),
      }),
    ]);
  const mine = area(add(found({ kind: 'subject' }, 'their-photo')));

  for (const [name, { keep, goes }] of Object.entries(KEPT)) {
    for (const way of ['copied to all', 'synced']) {
      it(`${name}, ${way}: ${goes ? 'the model’s' : 'none'}, and what the other’s keeps stays`, () => {
        const from = photo([
          step('ours', 'cutout', {
            background: 'color',
            color: '#ff0000',
            keep,
            fringe: 30,
          }),
          vignette(),
        ]);
        const send = WAYS[way];
        // One with none gets the model’s, or none.
        const none = send(from, photo([]));
        expect(cutouts(none)).toHaveLength(goes ? 1 : 0);
        expect(holdsPixels(none.steps)).toBe(false);
        if (goes) {
          expect(cutouts(none)[0].values.keep).toBeFalsy();
          expect(cutouts(none)[0].values.fringe).toBeFalsy();
          expect(cutouts(none)[0].values.color).toBe('#ff0000');
        }
        // One whose background is gone keeps it gone.
        const model = send(from, theirs());
        expect(cutouts(model)).toHaveLength(1);
        expect(cutouts(model)[0].values.keep).toBeFalsy();
        expect(
          model.steps.some(({ toolId }) => toolId === 'layer:vignette'),
        ).toBe(true);
        // And one gone over by hand keeps what was done.
        const byHand = send(from, theirs(mine));
        expect(cutouts(byHand)).toHaveLength(1);
        expect(cutouts(byHand)[0].values).toMatchObject({
          keep: mine,
          fringe: 60,
          ...(goes ? { color: '#ff0000' } : { background: 'transparent' }),
        });
      });
    }

    it(`${name}, carried as it is made: nothing comes or goes for it`, () => {
      const at = (values: FormValues) =>
        photo([step('ours', 'cutout', values), vignette()]);
      const model = at({ background: 'transparent' });
      const byHand = at({ background: 'transparent', keep, fringe: 30 });
      expect(carriedChanges(model, byHand)).toEqual([]);
      expect(carriedChanges(byHand, model)).toEqual([]);
      const shadow = carriedChanges(
        byHand,
        at({ background: 'transparent', keep, fringe: 30, shadow: 40 }),
      );
      expect(shadow.map(({ values }) => values)).toEqual(
        goes ? [{ shadow: 40 }] : [],
      );
    });
  }

  it('goes only where the first photo’s was taken away, and never one gone over by hand', () => {
    const gone = photo([vignette()]);
    expect(cutouts(WAYS.synced(gone, theirs()))).toHaveLength(0);
    expect(cutouts(WAYS.synced(gone, theirs(mine)))).toHaveLength(1);
    const had = photo([step('ours', 'cutout'), vignette()]);
    const changes = carriedChanges(had, gone);
    expect(
      cutouts(after(theirs(), carryChanges(theirs(), changes, 'a'))),
    ).toHaveLength(0);
    expect(carryChanges(theirs(mine), changes, 'a')).toBeNull();
  });

  it('records what is of its photo in no action', () => {
    const { keep } = KEPT['the subject, painted on'];
    const model = photo([step('ours', 'cutout')]);
    const byHand = photo([
      step('ours', 'cutout', { keep, fringe: 30, shadow: 20 }),
    ]);
    const [command] = recordCommands([
      { label: 'Paint', before: model, after: byHand },
    ]);
    expect(command.changed?.[0].values).toEqual({ shadow: 20 });
  });
});

describe('a copy', () => {
  const clipped = () =>
    photo(
      [
        step('board', 'board', {}, { groupId: 'layer' }),
        step('shape', 'shape', {}, { groupId: 'layer' }),
        step(
          'clip',
          'text',
          { mask: 'layer', maskLayer: 'shape' },
          { groupId: 'layer' },
        ),
        step(
          'live',
          'text',
          mask(
            area(add({ kind: 'subject', from: 'live' }), {
              op: 'intersect',
              shape: { kind: 'layer', id: 'layer' },
            }),
          ),
          { groupId: 'layer' },
        ),
      ],
      { layer: { id: 'layer', name: 'Layer', enabled: true, board: true } },
    );

  it.each([
    [
      'of the photo',
      (from: PhotoDocument) => after(EMPTY, copySteps(from, 'a')),
    ],
    [
      'of the layer',
      (from: PhotoDocument) => {
        const made = after(
          from,
          duplicate(from, { kind: 'group', groupId: 'layer' }),
        );
        return { ...made, steps: made.steps.slice(4) };
      },
    ],
  ])(
    'is clipped by the copy of what the original was, and looks at itself: %s',
    (_, copy) => {
      const { steps } = copy(clipped());
      const [board, shape, clip, live] = steps;
      expect(clip.values.maskLayer).toBe(shape.id);
      expect(live.values.maskSelection).toMatchObject({
        parts: [{ shape: { from: live.id } }, { shape: { id: board.groupId } }],
      });
    },
  );
});
