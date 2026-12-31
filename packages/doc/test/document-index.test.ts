import { describe, expect, it } from 'vitest';

import {
  documentText,
  groupSpan,
  groupSteps,
  keepIndex,
  layerMaskId,
  layerName,
  maskNow,
  onlyBelow,
  onlyThingOn,
  ownStepOf,
  type PhotoDocument,
  type Step,
  savedDocument,
  settle,
  zoneSpans,
} from '../src';
import { keptIndex } from '../src/document-index';

/** Numbers that are the same every time. */
function dice(seed: number) {
  let at = seed;
  return (below: number) => {
    at = (at * 1103515245 + 12345) % 2147483648;
    return Math.floor((at / 2147483648) * below);
  };
}

const KINDS = ['shape', 'text', 'adjust', 'curve', 'blur', 'retouch', 'fill'];

/** A document of layers in layers, with things, corrections, blurs and clips on them. */
function made(seed: number): PhotoDocument {
  const roll = dice(seed);
  const steps: Step[] = [
    { id: 'own', toolId: 'layer:adjust', values: {}, enabled: true },
    { id: 'crop', toolId: 'layer:crop', values: {}, enabled: true },
  ].map((step) => ({ ...step, overrides: {} }));
  const groups: PhotoDocument['groups'] = {};
  let count = 0;
  const fill = (parent: string | undefined, depth: number) => {
    for (let n = 1 + roll(4); n > 0; n--) {
      const id = `s${count++}`;
      if (depth < 3 && roll(3)) {
        groups[id] = {
          id,
          name: id,
          enabled: true,
          board: roll(8) > 0,
          ...(parent ? { parent } : {}),
          ...(roll(4) ? {} : { adjusts: true }),
          ...(roll(6) ? {} : { passThrough: true }),
          ...(roll(6) ? {} : { locked: true }),
        };
        if (groups[id].board) {
          steps.push({
            id,
            toolId: 'layer:board',
            values: { placement: { x: 0, y: 0, width: 1, height: 1 } },
            overrides: {},
            enabled: true,
            groupId: id,
          });
        }
        fill(id, depth + 1);
      } else {
        const by = steps[roll(steps.length)].id;
        steps.push({
          id,
          toolId: `layer:${KINDS[roll(KINDS.length)]}`,
          values: roll(3) ? {} : { mask: 'layer', maskLayer: by },
          overrides: {},
          enabled: true,
          ...(parent ? { groupId: parent } : {}),
        });
      }
    }
  };
  for (let n = 0; n < 4; n++) fill(undefined, 0);
  steps.push({
    id: 'out',
    toolId: 'layer:encode',
    values: {},
    overrides: {},
    enabled: true,
  });
  return { steps, groups, selection: { kind: 'source' } };
}

const read = (photo: PhotoDocument) => ({
  zones: zoneSpans(photo),
  steps: photo.steps.map((step) => ({
    name: layerName(photo, step),
    only: onlyBelow(photo, step.id),
    mask: layerMaskId(photo, step.id),
    now: maskNow(photo, step.id),
  })),
  groups: Object.keys(photo.groups).map((id) => ({
    own: ownStepOf(photo, id),
    on: onlyThingOn(photo, id),
    span: groupSpan(photo, id),
    steps: groupSteps(photo, id).map((step) => step.id),
    only: onlyBelow(photo, id),
    mask: layerMaskId(photo, id),
  })),
  nothing: [groupSpan(photo, 'none'), groupSteps(photo, 'none')],
});

describe('what is kept of a document that is shown', () => {
  it('goes on to the one an edit of values leaves, and reads as made anew', () => {
    let handed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const roll = dice(seed);
      const start = made(seed);
      let photo = settle(start, start);
      keepIndex(photo);
      for (let n = 0; n < 6; n++) {
        // Values of some, now and then what turns one off or moves it.
        const steps = photo.steps.map((step) =>
          roll(5)
            ? step
            : {
                ...step,
                values: { ...step.values, opacity: roll(100) },
                enabled: roll(4) > 0,
              },
        );
        if (n === 4) steps.reverse();
        photo = settle(photo, { ...photo, steps });
        if (keptIndex(photo.steps)) handed++;
        expect(read(photo), `document ${seed}, edit ${n}`).toEqual(
          read({ ...photo, steps: [...photo.steps] }),
        );
        keepIndex(photo);
      }
    }
    expect(handed).toBeGreaterThan(20);
  }, 30_000);

  it('reads as it does without', () => {
    let clips = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const photo = made(seed);
      const before = read(photo);
      clips += before.steps.filter(({ only }) => only).length;
      keepIndex(photo);
      expect(read(photo), `document ${seed}`).toEqual(before);
    }
    expect(clips).toBeGreaterThan(20);
  });

  it('is of those steps and groups only', () => {
    const photo = made(7);
    keepIndex(photo);
    const [id] = Object.keys(photo.groups);
    const other = { ...photo, groups: { ...photo.groups } };
    delete other.groups[id];
    expect(read(other)).toEqual(read({ ...other, steps: [...other.steps] }));
    const fewer = { ...photo, steps: photo.steps.slice(3) };
    expect(ownStepOf(fewer, id)).toBe(
      fewer.steps.find(
        (step) => step.groupId === id && step.toolId === 'layer:board',
      ),
    );
  });

  it('leaves a group in two places as it is read without', () => {
    const photo = made(7);
    const id = Object.keys(photo.groups)[0];
    const apart = {
      ...photo,
      steps: [
        ...photo.steps,
        { ...photo.steps[2], id: 'far', toolId: 'layer:shape', groupId: id },
      ],
    };
    const before = read(apart);
    keepIndex(apart);
    expect(read(apart)).toEqual(before);
  });
});

it('is the same in its file, each step put into words once', () => {
  const photo = made(5);
  const saved = savedDocument({ ...photo, layout: { ppi: 300 } });
  const [first, ...rest] = photo.steps;
  const other = { ...saved, steps: [...rest, { ...first, enabled: false }] };
  for (const each of [saved, other, { ...saved, steps: [] }]) {
    expect(JSON.parse(documentText(each))).toEqual(
      JSON.parse(JSON.stringify(each)),
    );
  }
});
