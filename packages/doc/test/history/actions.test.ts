import { describe, expect, test } from 'vitest';

import {
  actionSummary,
  changeActionCommand,
  type Edit,
  editStepProps,
  moveLayers,
  type PhotoAction,
  type PhotoDocument,
  playAction,
  readActions,
  recordCommands,
  toggleStep,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** Edits in a row, each an undo step as the store keeps it. */
function recording(
  start: PhotoDocument,
  edits: ((photo: PhotoDocument) => Edit<unknown> | null)[],
) {
  const entries: {
    label: string;
    before: PhotoDocument;
    after: PhotoDocument;
  }[] = [];
  let photo = start;
  for (const make of edits) {
    const edit = make(photo);
    if (!edit) throw new Error('nothing to do');
    const next = after(photo, edit);
    entries.push({ label: edit.label, before: photo, after: next });
    photo = next;
  }
  return { entries, photo };
}

const stepsOf = (photo: PhotoDocument, toolId: string) =>
  photo.steps.filter((step) => step.toolId === toolId);

const play = (
  photo: PhotoDocument,
  commands: ReturnType<typeof recordCommands>,
) => {
  const edit = playAction(photo, { commands });
  return { edit, photo: edit ? after(photo, edit) : photo };
};

describe('actions', () => {
  test('a layer added and set, then a text on its own layer, play on another photo as one edit', () => {
    let curve = '';
    const { entries } = recording(EMPTY, [
      (photo) => {
        const made = layered(photo, 'layer:levels');
        curve = made.id;
        return { ...diffOf(made.photo), label: 'Add Levels' };
      },
      (photo) => editStepProps(photo, curve, [['layer.gamma', 1.4]]),
      (photo) => {
        const made = layered(photo, 'layer:text', {
          values: { text: '© Studio' },
        });
        return { ...diffOf(made.photo), label: 'Add Text' };
      },
    ]);
    const commands = recordCommands(entries);
    expect(commands).toHaveLength(3);
    expect(commands[2].label).toBe('Add Text');
    // The photo's own levels: set there, whether it has any or not.
    expect(commands[1].changed?.[0].target).toEqual({
      toolId: 'layer:levels',
      own: true,
    });

    const other = layered(EMPTY, 'layer:adjust', { values: { exposure: 1 } });
    const { edit, photo } = play(other.photo, commands);
    expect(edit?.result).toEqual({ played: 3, skipped: [] });
    const [levels] = stepsOf(photo, 'layer:levels');
    expect(levels.values.gamma).toBe(1.4);
    expect(levels.id).not.toBe(curve);
    const [text] = stepsOf(photo, 'layer:text');
    expect(text.values.text).toBe('© Studio');
    expect(text.groupId && photo.groups[text.groupId]?.board).toBe(true);
    // What it had stays.
    expect(stepsOf(photo, 'layer:adjust')[0].values.exposure).toBe(1);

    // Played twice, twice the layers: each play makes its own. The photo's
    // own settings are only set again.
    const again = play(photo, commands).photo;
    expect(stepsOf(again, 'layer:text')).toHaveLength(2);
    expect(stepsOf(again, 'layer:levels')).toHaveLength(1);
  });

  test('a setting the photo had changes on photos that have it, and is made where there is none; what isn’t the photo’s own is passed by', () => {
    const start = layered(EMPTY, 'layer:adjust', { values: { exposure: 0 } });
    const { entries } = recording(start.photo, [
      (photo) => editStepProps(photo, start.id, [['layer.exposure', 0.7]]),
      (photo) =>
        toggleStep(
          photo,
          photo.steps.findIndex((s) => s.id === start.id),
        ),
    ]);
    const commands = recordCommands(entries);
    expect(commands[0].changed?.[0].target).toEqual({
      toolId: 'layer:adjust',
      own: true,
    });

    const other = layered(EMPTY, 'layer:adjust', { values: { exposure: -1 } });
    const played = play(other.photo, commands).photo;
    const [adjust] = stepsOf(played, 'layer:adjust');
    expect(adjust.values.exposure).toBe(0.7);
    expect(adjust.enabled).toBe(false);

    const bare = play(EMPTY, commands).photo;
    expect(stepsOf(bare, 'layer:adjust')[0].values.exposure).toBe(0.7);

    // A text it had, changed: there is none on this one.
    const text = layered(EMPTY, 'layer:text');
    const { entries: worded } = recording(text.photo, [
      (photo) => editStepProps(photo, text.id, [['layer.text', 'Sold']]),
    ]);
    const words = recordCommands(worded);
    expect(playAction(EMPTY, { commands: words })).toBeNull();
    const mixed = playAction(EMPTY, { commands: [...words, ...commands] });
    expect(mixed?.result).toEqual({
      played: 2,
      skipped: [{ label: words[0].label, why: 'missing' }],
    });
  });

  test('pixels of the recorded photo are kept but never played; a command turned off is passed by', () => {
    const { entries } = recording(EMPTY, [
      (photo) => ({
        ...diffOf(
          layered(photo, 'layer:bitmap', { values: { asset: 'asset-1' } })
            .photo,
        ),
        label: 'Merge',
      }),
      (photo) => ({
        ...diffOf(layered(photo, 'layer:levels').photo),
        label: 'Add Levels',
      }),
    ]);
    const commands = recordCommands(entries);
    expect(commands[0].pixels).toBe(true);
    const played = playAction(EMPTY, { commands });
    expect(played?.result).toEqual({
      played: 1,
      skipped: [{ label: 'Merge', why: 'pixels' }],
    });

    const action = { id: 'a', name: 'Look', commands };
    const off = changeActionCommand(action, 1, { on: false });
    expect(playAction(EMPTY, off ?? action)).toBeNull();
    const brighter = changeActionCommand(action, 1, { values: { gamma: 2 } });
    const photo = after(EMPTY, playAction(EMPTY, brighter ?? action));
    expect(stepsOf(photo, 'layer:levels')[0].values.gamma).toBe(2);
    expect(changeActionCommand(action, 9, { on: false })).toBeNull();
  });

  test('a step moved goes to the same place on another photo', () => {
    const two = (photo: PhotoDocument) =>
      layered(layered(photo, 'layer:levels').photo, 'layer:curve').photo;
    const start = two(EMPTY);
    const order = (photo: PhotoDocument) =>
      photo.steps.map((step) => step.toolId);
    expect(order(start)).toEqual(['layer:levels', 'layer:curve']);
    const { entries } = recording(start, [
      (photo) =>
        moveLayers(photo, [photo.steps[1].id], {
          at: 'under',
          id: photo.steps[0].id,
        }),
    ]);
    const commands = recordCommands(entries);
    const played = after(start, playAction(start, { commands }));
    expect(order(played)).toEqual(['layer:curve', 'layer:levels']);
  });

  test('are kept and read back; what does not read is left out', () => {
    const { entries } = recording(EMPTY, [
      (photo) => ({
        ...diffOf(layered(photo, 'layer:levels').photo),
        label: 'Add Levels',
      }),
    ]);
    const action = { id: 'a', name: 'Look', commands: recordCommands(entries) };
    const kept = JSON.parse(JSON.stringify([action, { id: 'b' }, 'x']));
    expect(readActions(kept)).toEqual([action]);
    expect(readActions(null)).toEqual([]);
  });

  test('in short are their names and their commands’ labels, without values', () => {
    const action: PhotoAction = {
      id: 'a',
      name: 'Look',
      commands: [
        {
          label: 'Add Levels',
          on: true,
          changed: [
            {
              target: { toolId: 'layer:levels', nth: 0 },
              values: { gamma: 2 },
            },
          ],
        },
        { label: 'Stamp', on: false, pixels: true },
      ],
    };
    expect(actionSummary(action)).toEqual({
      id: 'a',
      name: 'Look',
      commands: [
        { label: 'Add Levels', on: true },
        { label: 'Stamp', on: false, pixels: true },
      ],
    });
  });
});

/** An edit that makes the document `to`. */
function diffOf(to: PhotoDocument): Edit {
  return {
    label: 'Edit',
    steps: to.steps,
    groups: to.groups,
    selection: to.selection,
    result: undefined,
  };
}
