import type { Step, StepGroup } from '@photo/doc';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * A layer the engine couldn't draw is never left out of a file in silence
 * (E-12): it is found with its name and why, in the photo and in those it
 * shows, a photo that couldn't be calculated gives no file of its older
 * edits, and pixels that would lose a layer aren't made.
 */

const schedule = vi.fn();
const tryAgain = vi.fn();
vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: (...args: unknown[]) => schedule(...args),
  tryAgain: (...args: unknown[]) => tryAgain(...args),
}));

const { usePhotoStore } = await import('../../src/entities/photo');
const {
  computedPhoto,
  failureIn,
  failureSaid,
  gatherNotDrawn,
  mustDraw,
  notDrawn,
  notDrawnSaid,
  retryNotDrawn,
  undrawnOf,
} = await import('../../src/entities/photo/lib/not-drawn');

const store = () => usePhotoStore.getState();
const WHY = 'This pattern has no picture.';

const file = new Blob(['source'], { type: 'image/png' });
const source = {
  blob: file,
  url: '',
  thumbUrl: '',
  thumbBlob: new Blob(),
  width: 100,
  height: 100,
  type: file.type,
  size: file.size,
};

const step = (id: string, fields: Partial<Step> = {}): Step => ({
  id,
  toolId: 'layer:pattern',
  values: {},
  enabled: true,
  ...fields,
});

const board = (id: string, fields: Partial<StepGroup> = {}): StepGroup => ({
  id,
  name: id,
  enabled: true,
  board: true,
  ...fields,
});

function open(
  id: string,
  steps: Step[],
  groups: StepGroup[] = [],
  errors: Record<string, string> = {},
) {
  store().addPhotos([
    {
      id,
      name: `${id}.png`,
      source,
      steps,
      groups: Object.fromEntries(groups.map((group) => [group.id, group])),
      selection: { kind: 'output' as const },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
  store().setStepResults(
    id,
    Object.fromEntries(
      steps.map((each) => [
        each.id,
        {
          width: 100,
          height: 100,
          thumbUrl: '',
          passthrough: !!errors[each.id],
          summary: '',
          chain: each.id,
        },
      ]),
    ),
    [],
  );
  store().setUndrawn(id, errors);
  store().setOutput(id, null, undefined, []);
  store().setComputing(id, false);
}

beforeEach(() => {
  schedule.mockClear();
  tryAgain.mockClear();
});

describe('the layers a picture is missing', () => {
  it('are the ones that failed and are on, by name, with why', () => {
    const steps = [
      step('drawn'),
      step('failed', { groupId: 'Badge' }),
      step('off', { enabled: false }),
      step('in-hidden', { groupId: 'Hidden' }),
    ];
    const groups = [board('Badge'), board('Hidden', { enabled: false })];
    open('a', steps, groups, { failed: WHY, off: WHY, 'in-hidden': WHY });
    expect(notDrawn('a')).toEqual([
      {
        stepId: 'failed',
        layerId: 'Badge',
        layer: 'Badge',
        why: WHY,
        photoId: 'a',
        photo: 'a.png',
      },
    ]);
  });

  it('are every one that failed, two on a layer and one in a layer in it', () => {
    const steps = [
      step('own', { groupId: 'Card' }),
      step('bad', { groupId: 'Inner' }),
      step('fine', { groupId: 'Card' }),
      step('second', { groupId: 'Card' }),
      step('third', { groupId: 'Card' }),
      step('other'),
    ];
    const groups = {
      Card: board('Card'),
      Inner: board('Inner', { parent: 'Card' }),
    };
    const errors: Record<string, string> = {
      bad: WHY,
      second: WHY,
      third: 'No model.',
      other: WHY,
    };
    expect(undrawnOf({ steps, groups }, (id) => errors[id])).toEqual([
      { stepId: 'bad', layerId: 'Inner', layer: 'Inner', why: WHY },
      { stepId: 'second', layerId: 'Card', layer: 'Card', why: WHY },
      { stepId: 'third', layerId: 'Card', layer: 'Card', why: 'No model.' },
      {
        stepId: 'other',
        layerId: 'other',
        layer: 'Pattern fill',
        why: WHY,
      },
    ]);
  });

  it('include those of the photos it shows, and end when they show each other', () => {
    const shows = (id: string, other: string) =>
      step(id, { toolId: 'layer:image', values: { photos: [other] } });
    open('logo', [shows('back', 'poster'), step('mark')], [], { mark: WHY });
    open('poster', [shows('logo-on', 'logo')]);
    expect(notDrawn('poster')).toMatchObject([
      { stepId: 'mark', photoId: 'logo', photo: 'logo.png' },
    ]);
    // Asked for both, each once.
    expect(notDrawn(['poster', 'logo'])).toHaveLength(1);
  });
});

describe('what is said of them', () => {
  const missing = (layer: string, photo = 'a') => ({
    stepId: layer,
    layerId: layer,
    layer,
    why: WHY,
    photoId: photo,
    photo: `${photo}.png`,
  });

  it('nothing when every layer is there', () => {
    expect(notDrawnSaid([])).toBeUndefined();
  });

  it('the layer and why, each once however many files lack it', () => {
    const said = notDrawnSaid([missing('Badge'), missing('Badge')]);
    expect(said?.note).toBe(
      `“Badge” couldn’t be drawn and isn’t in it: ${WHY}`,
    );
    expect(said?.said).toBe(said?.note);
  });

  it('the photo too when there are several, and how many more past three', () => {
    const said = notDrawnSaid([
      missing('One'),
      missing('Two', 'b'),
      missing('Three'),
      missing('Four'),
      missing('Five'),
    ]);
    expect(said?.note).toContain('“Two” of b.png couldn’t be drawn');
    expect(said?.note).not.toContain('Four');
    expect(said?.note).toMatch(/2 more layers couldn’t be drawn\.$/);
  });
});

describe('a photo that couldn’t be calculated', () => {
  it('gives no picture of its older edits, and says why', async () => {
    open('broken', [step('one')]);
    store().setFailed('broken', 'Out of memory.');
    const error = await computedPhoto('broken').catch((e: unknown) => e);
    expect(String(error)).toContain('“broken.png” could not be calculated');
    expect(failureSaid(error, 'otherwise')).toContain('Out of memory.');
    // Calculated since: its picture is the photo as it is.
    store().setOutput('broken', null, undefined, []);
    await expect(computedPhoto('broken')).resolves.toMatchObject({
      photo: { id: 'broken' },
    });
  });

  it('other failures keep the words given for them', () => {
    expect(failureSaid(new Error('x'), 'otherwise')).toBe('otherwise');
  });
});

describe('pixels made of layers', () => {
  it('are refused when one of them, or what it clips by, isn’t drawn', () => {
    const card = { groupId: 'Card' };
    open(
      'm',
      [
        step('fine', card),
        step('first', card),
        step('bad', card),
        step('else'),
      ],
      [board('Card')],
      { first: WHY, bad: WHY },
    );
    const job = (id: string, clips = {}) => ({
      id,
      enabled: true,
      layers: [],
      clips,
    });
    expect(() => mustDraw('m', [job('fine'), job('else')])).not.toThrow();
    expect(() => mustDraw('m', [job('fine'), job('bad')])).toThrow(
      'the pixels would be without it',
    );
    expect(() => mustDraw('m', [job('fine', { bad: [job('bad')] })])).toThrow(
      WHY,
    );
  });

  it('are refused when one shows a photo with a layer missing, by its name', () => {
    open('logo', [step('mark')], [], { mark: WHY });
    open('poster', [step('shows'), step('plain')]);
    const image = (enabled: boolean) => ({
      id: 'shows',
      enabled,
      layers: [{ id: 'i', kind: 'image', props: { photos: ['logo'] } }],
    });
    expect(() => mustDraw('poster', [image(true)])).toThrow(
      '“Pattern fill” of logo.png couldn’t be drawn',
    );
    // Hidden, it shows nothing; another layer is its own.
    expect(() => mustDraw('poster', [image(false)])).not.toThrow();
    expect(() =>
      mustDraw('poster', [{ id: 'plain', enabled: true, layers: [] }]),
    ).not.toThrow();
  });

  it('of a draft: the last run’s failures aren’t its own, a tool there isn’t is', () => {
    const gone = step('gone', { toolId: 'layer:gone' });
    open('d', [step('bad'), gone], [], { bad: WHY, gone: 'Not here.' });
    const job = (id: string) => ({ id, enabled: true, layers: [] });
    const draft = { draft: true };
    expect(() => mustDraw('d', [job('bad')], draft)).not.toThrow();
    expect(() => mustDraw('d', [job('gone')], draft)).toThrow('Not here.');
  });

  it('what drawing said of a draft’s own steps is named, hidden ones too', () => {
    open('e', []);
    const draft = {
      id: 'e',
      name: 'e.png',
      steps: [step('new', { groupId: 'Badge', enabled: false })],
      groups: { Badge: board('Badge') },
    };
    const apart = gatherNotDrawn(draft);
    apart.failed([{ stepId: 'new', why: WHY }]);
    expect(apart.layers()).toMatchObject([
      { stepId: 'new', layer: 'Badge', why: WHY, photo: 'e.png' },
    ]);
  });
});

describe('Try again', () => {
  it('calculates what failed anew, where it failed', () => {
    open('inner', [step('bad')], [], { bad: WHY });
    open('outer', [
      step('shows', { toolId: 'layer:image', values: { photos: ['inner'] } }),
    ]);
    schedule.mockClear();
    expect(retryNotDrawn('outer')).toBe(true);
    expect(tryAgain.mock.calls).toEqual([['bad']]);
    expect(schedule.mock.calls).toEqual([['inner']]);
  });

  it('does nothing when nothing failed', () => {
    open('well', [step('good')]);
    schedule.mockClear();
    expect(retryNotDrawn('well')).toBe(false);
    expect(schedule).not.toHaveBeenCalled();
    expect(failureIn(store().results.well)('good')).toBeUndefined();
  });
});
