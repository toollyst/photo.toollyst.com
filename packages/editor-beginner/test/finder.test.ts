import {
  addLayer,
  BOARD_TOOL,
  clipTo,
  FEATURES,
  mediaClips,
  type PhotoDocument,
  placeVideo,
  settle,
  trimClip,
} from '@photo/doc';
import {
  definePanel,
  msg,
  type Photo,
  registerPanels,
  usePhotoStore,
} from '@photo/editor';
import { registerPlatform } from '@photo/editor/platform';
import { plainText, type Translate } from '@photo/engine';
import { SearchIcon } from 'lucide-react';
import { beforeAll, describe, expect, test } from 'vitest';

import { ADD_ITEMS, findItems } from '../src/features/add-items';
import { EDITOR_FORMS, EDITOR_TOOLS } from '../src/pages/beginner-editor';
import { BEGINNER_KEYS } from '../src/pages/beginner-editor/model/keys';
import {
  featureFormOf,
  registerFeatureForms,
} from '../src/shared/lib/feature-forms';
import { commandsFor, waits } from '../src/widgets/finder/model/commands';
import { WHERE } from '../src/widgets/finder/model/where';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};
type HistoryEntry = ReturnType<
  typeof usePhotoStore.getState
>['undoStack'][string][number];

const asPhoto = (photo: PhotoDocument) =>
  ({ ...photo, id: 'p', source: { width: 400, height: 300 } }) as Photo;
const holding = (toolId: string) => {
  const edit = addLayer(EMPTY, { toolId, name: 'Layer' }, []);
  if (!edit) throw new Error('nothing added');
  return asPhoto(settle(EMPTY, edit));
};

beforeAll(() => {
  registerPlatform({
    settings: { get: () => null },
  } as unknown as Parameters<typeof registerPlatform>[0]);
  registerFeatureForms(EDITOR_FORMS);
  registerPanels([
    definePanel({
      id: 'editor',
      title: msg('Editor'),
      icon: SearchIcon,
      places: {},
      keys: BEGINNER_KEYS,
    }),
  ]);
});

const names = (
  typed: string,
  photo = asPhoto(EMPTY),
  t: Translate = plainText,
) => findItems(commandsFor(photo), typed, t).map(({ name }) => name);

describe('finding a command by its name', () => {
  test('every feature is there, but for those whose screens are to be made', () => {
    const found = new Set(
      commandsFor(asPhoto(EMPTY)).flatMap(({ features }) => features ?? []),
    );
    expect(
      FEATURES.filter(({ id }) => !found.has(id) && !waits(id)).map(
        ({ id }) => id,
      ),
    ).toEqual([]);
    // Nor any that is said to wait and is there.
    expect([...found].filter(waits)).toEqual([]);
  });

  test('every tool, everything there is to add, and every key', () => {
    const all = commandsFor(asPhoto(EMPTY));
    const ids = new Set(all.map(({ id }) => id));
    expect(ids.size).toBe(all.length);
    for (const { id } of EDITOR_TOOLS) expect(ids).toContain(`tool:${id}`);
    for (const { id } of ADD_ITEMS) expect(ids).toContain(`add:${id}`);
    const keys = new Set(all.flatMap(({ key }) => key ?? []));
    for (const id of ['edits.copy', 'view.rulers', 'photo.undo', 'layer.up']) {
      expect(keys).toContain(id);
    }
  });

  test('what opens a form has one, and what takes a tool has it', () => {
    const tools = new Set(EDITOR_TOOLS.map(({ id }) => id));
    for (const [id, where] of Object.entries(WHERE)) {
      if (where === 'form') expect(featureFormOf(id), id).toBeTruthy();
      else if ('tool' in where) expect(tools, id).toContain(where.tool);
    }
  });

  test('by its own name first, then by what others call it', () => {
    expect(names('crop')[0]).toBe('Crop');
    expect(names('exposure')[0]).toBe('Exposure');
    expect(names('magic wand')[0]).toBe('Color');
    expect(names('spot healing')[0]).toBe('Erase');
    expect(names('sync')).toContain('Paste edits…');
    expect(names('rulers')[0]).toBe('Rulers');
    expect(names('no such thing')).toEqual([]);
    // Of two alike, the one that can be done: the photo's own trace.
    const [trace] = findItems(
      commandsFor(asPhoto(EMPTY)),
      'image trace',
      plainText,
    );
    expect(trace.why).toBeUndefined();
    // One photo is enough to print.
    const [print] = findItems(commandsFor(asPhoto(EMPTY)), 'print', plainText);
    expect([print.name, print.why]).toEqual(['Print', undefined]);
  });

  // docs/menus: what is here by another name, among the first three.
  test.each([
    ['content-aware fill', ['Erase']],
    ['puppet warp', ['Puppet pins']],
    ['perspective warp', ['Perspective planes']],
    ['free transform', ['Select']],
    ['define pattern', ['Make pattern']],
    ['define brush preset', ['Brush']],
    ['define custom shape', ['Custom shapes']],
    ['brightness/contrast', ['Light', 'Brightness & color']],
    ['hue/saturation', ['Hue & saturation']],
    ['shadows/highlights', ['Light', 'Highlights & shadows']],
    ['replace color', ['Point color', 'Pick a color on the photo']],
    ['desaturate', ['Black & white, on and off']],
    ['auto tone', ['Auto']],
    ['auto color', ['Auto']],
    ['image rotation', ['Crop']],
    ['duplicate image', ['Duplicate the photo']],
    ['calculations', ['Saved selections']],
    ['data sets', ['Many from a sheet']],
    ['layer via copy', ['Copy to a layer']],
    ['layer style', ['Layer effects']],
    ['drop shadow', ['Layer effects']],
    ['create clipping mask', ['Clipping mask']],
    ['smart object', ['Linked copy']],
    ['convert to mockup', ['Mockup']],
    ['flatten image', ['Merge layers', 'Stamp visible']],
    ['defringe', ['Decontaminate colors', 'Matting']],
    ['select and mask', ['Refine selection']],
    ['inverse', ['Invert selection']],
    ['camera raw filter', ['Camera RAW']],
    ['vanishing point', ['Perspective planes']],
    ['smart sharpen', ['Sharpness']],
    ['proof colors', ['Print preview']],
    ['new guide', ['Guides']],
    ['save for web', ['Export']],
    ['file info', ['Metadata presets']],
    ['warp text', ['Warp', 'Effects']],
    ['create outlines', ['Convert to shapes']],
    ['pathfinder', ['Shape builder', 'Add together']],
    ['envelope distort', ['Warp', 'Make with top object']],
    ['intertwine', ['Shape builder', 'Part in front']],
    ['global edit', ['Select same']],
    ['graphic styles', ['Graphic style']],
    ['eyedropper', ['Color samples', 'White balance dropper']],
    ['virtual copy', ['Duplicate the photo']],
    ['panorama', ['Merge the open photos…']],
    ['hdr', ['HDR toning', 'Merge the open photos…']],
    ['sync settings', ['Paste edits…']],
    ['snapshots', ['Layer comps']],
    ['before/after', ['Before and after, side by side', 'Before and after']],
    ['soft proofing', ['Print preview']],
    ['watermark', ['Export with settings…']],
    ['keywords', ['Keyword list']],
    ['collections', ['Home']],
    ['radial filter', ['Mask']],
    ['graduated filter', ['Mask']],
    ['adjustment brush', ['Mask']],
    ['super resolution', ['Upscale', 'Image size']],
    ['lens profile', ['Lens']],
    ['crop overlay', ['Crop']],
    ['clipping', ['Clipping mask', 'Lost shadows and highlights']],
    ['vectorscope', ['Lost shadows and highlights']],
    ['preferences', ['Your work']],
    ['keyboard shortcuts', ['Keys']],
  ])('%s, as another program calls it', (typed, ours) => {
    const first = names(typed).slice(0, 3);
    expect(
      ours.some((name) => first.includes(name)),
      `${first}`,
    ).toBe(true);
  });

  test('says what is missing for what can’t be done now', () => {
    const why = (id: string, photo = asPhoto(EMPTY)) =>
      commandsFor(photo).find((each) => each.id === id)?.why;
    expect(why('do:frame')).toBe('Select a layer first.');
    expect(why('do:fill-area')).toBe('Select a part of the photo first.');
    expect(why('combine:unite')).toBe('Select two or more layers first.');
    expect(why('add:image:photo')).toBe('Open another photo too.');
    expect(why('tool:crop')).toBeUndefined();
    expect(why('do:break-instance')).toBe('Select a layer first.');
    expect(why('do:linked-copy')).toBe('Select a layer first.');
    const text = holding('layer:text');
    expect(why('align:left', text)).toBeUndefined();
    expect(why('case:upper', text)).toBeUndefined();
    expect(why('case:upper')).toBe('Add a text first.');
    expect(why('do:variable-font')).toBe('Select a text first.');
  });

  test('Undo and Redo with nothing to do say so', () => {
    const whyOf = () =>
      Object.fromEntries(
        commandsFor(asPhoto(EMPTY))
          .filter(({ id }) => /^key:photo\.(un|re)do$/.test(id))
          .map(({ id, why }) => [id, why]),
      );
    usePhotoStore.setState({ undoStack: {}, redoStack: {} });
    expect(whyOf()).toEqual({
      'key:photo.undo': 'There is nothing to undo.',
      'key:photo.redo': 'There is nothing to redo.',
    });
  });

  test('each can be done somewhere: on a photo, a thing of each kind, several, a selection', () => {
    type Added = string | [toolId: string, values: Record<string, unknown>];
    const many = (...added: Added[]) => {
      let doc = EMPTY;
      for (const each of added) {
        const [toolId, values] = typeof each === 'string' ? [each] : each;
        const edit = addLayer(doc, { toolId, name: 'Layer', values }, []);
        if (!edit) throw new Error('nothing added');
        doc = settle(doc, edit);
      }
      return asPhoto(doc);
    };
    const selected: Photo = {
      ...asPhoto(EMPTY),
      area: {
        parts: [
          {
            op: 'add',
            shape: {
              kind: 'rect',
              rect: { x: 0, y: 0, width: 0.5, height: 1 },
            },
          },
        ],
        feather: 0,
        invert: false,
      },
    };
    const ring = (from: number) => ({
      closed: true,
      points: [from, 1 - from].flatMap((x) =>
        (x === from ? [from, 1 - from] : [1 - from, from]).map((y) => ({
          x,
          y,
        })),
      ),
    });
    const two = many('layer:shape', 'layer:shape');
    const [under, over] = two.steps.filter(
      ({ toolId }) => toolId === 'layer:shape',
    );
    const clip = clipTo(two, { ids: [over.id], by: under.id });
    const clipped = clip ? asPhoto(settle(two, clip)) : two;
    // A clip of a file, later on the timeline than its start.
    const film = [
      (now: PhotoDocument) =>
        placeVideo(
          now,
          {
            videoId: 'file',
            stillId: 'still',
            video: { width: 320, height: 180, duration: 4 },
            frame: { width: 320, height: 180 },
            name: 'Clip',
          },
          [],
        ),
      (now: PhotoDocument) => trimClip(now, mediaClips(now)[0].id, 'start', 1),
    ].reduce((now, make) => {
      const edit = make(now);
      return edit ? settle(now, edit) : now;
    }, EMPTY);
    // One shape hidden, the layer they are on with a shadow.
    const untidied = asPhoto({
      ...two,
      steps: two.steps.map((step) =>
        step.toolId === BOARD_TOOL
          ? { ...step, values: { ...step.values, styleShadow: true } }
          : { ...step, enabled: step.id !== over.id },
      ),
    });
    const all = commandsFor(asPhoto(EMPTY));
    const done = new Set<string>();
    for (const photo of [
      asPhoto(EMPTY),
      selected,
      untidied,
      ...[
        'shape',
        'path',
        'bitmap',
        'image',
        'instance',
        'repeat',
        'live-paint',
        'symbols',
        'graph',
        'blur',
        'gradient-mesh',
        'wide-angle',
        'colorize',
      ].map((kind) => holding(`layer:${kind}`)),
      many('layer:shape', 'layer:text'),
      many(['layer:text', { position: 'free', fit: 'wrap' }], 'layer:shape'),
      many(['layer:shape', { mask: 'linear' }]),
      many(['layer:shape', { styleShadow: true, styleShadowGlobal: true }]),
      many(['layer:path', { path: [ring(0.1), ring(0.3)] }]),
      { ...holding('layer:shape'), area: selected.area },
      { ...holding('layer:shape'), layout: { bleed: 10 } },
      clipped,
      many(['layer:shape', { strokeWidth: 4, threeD: 'extrude' }]),
      ...['radial', 'depth', 'path', 'field', 'tilt'].map((method) =>
        many(['layer:blur', { method }]),
      ),
      many('layer:shape', 'layer:shape', 'layer:shape'),
      many('layer:bitmap', 'layer:bitmap'),
      asPhoto(film),
    ]) {
      // Something was done, and something undone.
      const step = { id: 'e' } as HistoryEntry;
      usePhotoStore.setState({
        photos: { p: photo },
        tabs: ['p'],
        undoStack: { p: [step] },
        redoStack: { p: [step] },
      });
      const ids = photo.steps.flatMap(({ id, toolId }) =>
        toolId === 'layer:board' ? [] : [id],
      );
      for (const picked of [[], ids]) {
        for (const each of commandsFor(photo, { photos: 3, picked })) {
          if (each.why) continue;
          // With something selected its menu has it, by the same key or as the same feature.
          for (const as of [each.id, each.key, ...(each.features ?? [])]) {
            if (as) done.add(as);
          }
        }
      }
    }
    expect(
      all.flatMap(({ id, key, features }) =>
        done.has(id) ||
        (key && done.has(key)) ||
        features?.some((feature) => done.has(feature)) ||
        // Once something is copied, and over a RAW file.
        id === 'copy:paste' ||
        id.startsWith('paste.') ||
        id === 'add:adjustment:raw'
          ? []
          : [id],
      ),
    ).toEqual([]);
  });

  test('the values of what is selected, by the layer they are of', () => {
    const all = commandsFor(holding('layer:blur'));
    const blur = all.filter(({ id }) => id.startsWith('layer-value:blur.'));
    expect(blur.length).toBeGreaterThan(2);
    expect(new Set(blur.map(({ place }) => place)).size).toBe(1);
  });

  test('in Korean while a syllable is still being typed, and by its first letters', () => {
    const KO: Record<string, string> = { Crop: '자르기', Exposure: '노출' };
    const ko: Translate = (text, vars) => plainText(KO[text] ?? text, vars);
    for (const typed of ['자', '자ㄹ', '자르', '자르ㄱ', '자르기', 'ㅈㄹㄱ']) {
      expect(names(typed, undefined, ko)[0], typed).toBe('Crop');
    }
    expect(names('ㄴㅊ', undefined, ko)[0]).toBe('Exposure');
  });
});
