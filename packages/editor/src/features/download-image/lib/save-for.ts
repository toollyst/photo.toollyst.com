import { type FormValues, materialize } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import {
  isHdrPhoto,
  isStepOn,
  type LayerRun,
  type Photo,
  type RenderedFile,
  type RenderOptions,
  renderStepsFiles,
  usePhotoStore,
} from '../../../entities/photo';
import { msg } from '../../../shared/i18n';

/*
 * Where the photo is going decides its pixel size: full size as edited,
 * 1080 px wide for Instagram, or small enough for a chat. The file itself
 * (format, quality, a size limit) stays what the photo's layers chose, e.g. a
 * cut-out keeps its transparent PNG and "under 300 KB" stays under 300 KB.
 * Photos whose steps choose nothing save as JPEG. The engine's own resize and
 * encode layers make the file, from the finished output. It never grows.
 */

export type SaveFor = 'original' | 'instagram' | 'small';

export const SAVE_FOR: readonly { id: SaveFor; label: string; note: string }[] =
  [
    { id: 'original', label: msg('Original'), note: msg('Full size') },
    { id: 'instagram', label: 'Instagram', note: '1080 px' },
    { id: 'small', label: msg('Small'), note: msg('For chats') },
  ];

type Target = { size: FormValues; quality: number };

const TARGETS: Record<Exclude<SaveFor, 'original'>, Target> = {
  // Instagram shows posts 1080 px wide.
  instagram: { size: { mode: 'width', width: 1080 }, quality: 90 },
  small: { size: { mode: 'longest', longest: 1280 }, quality: 75 },
};

/** The file settings the photo's steps chose: its last output layer that is on. */
export function outputSettingsOf(photo: Photo): FormValues | null {
  let settings: FormValues | null = null;
  for (const step of photo.steps) {
    const tool = getTool(step.toolId);
    if (!tool || !isStepOn(photo, step)) continue;
    for (const layer of materialize(tool, step)) {
      if (layer.kind === 'encode') {
        settings = layer.props;
      }
    }
  }
  return settings;
}

/**
 * For a file at a bit depth (doc's `bitsRender`): the file the photo's
 * steps chose (for a size, JPEG at its quality when none, as `fileFor`
 * makes it) and the size's resize.
 */
export function bitsSettingsFor(
  photo: Photo,
  saveFor: SaveFor,
): { own: FormValues | null; resize?: FormValues } {
  const own = outputSettingsOf(photo);
  if (saveFor === 'original') return { own };
  const target = TARGETS[saveFor];
  return {
    own: own ?? { format: 'image/jpeg', quality: target.quality },
    resize: { ...target.size, enlarge: false },
  };
}

/** An image format a photo can be saved as, whatever its steps chose. */
export type ImageFormat =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif';

/** The formats an HDR photo's light past white can be saved in, as a gain map. */
export const holdsHdr = (type: string): boolean =>
  type === 'image/jpeg' || type === 'image/avif';

/** How a file is asked for besides its format and size. */
export type FileAsk = {
  /** An HDR photo's JPEG or AVIF: with its light past white. As its layers chose when not said. */
  hdr?: boolean;
  /** Bytes a size limit keeps free for what is said in the file afterwards. */
  spare?: number;
} & Pick<RenderOptions, 'signal' | 'tell'>;

/** Quality for a format asked for at full size. */
const FULL_QUALITY = 92;

function stepsFor(
  target: Target | null,
  settings: FormValues | null,
  type: ImageFormat | undefined,
  hdr: boolean,
): LayerRun[] {
  return [
    ...(target
      ? [
          {
            toolId: 'layer:resize',
            values: { ...target.size, enlarge: false },
          },
        ]
      : []),
    type
      ? {
          toolId: 'layer:encode',
          values: {
            format: type,
            quality: target?.quality ?? FULL_QUALITY,
            ...(hdr && holdsHdr(type) ? { hdr } : {}),
          },
        }
      : settings
        ? { toolId: 'layer:encode', values: settings }
        : {
            toolId: 'layer:encode',
            values: {
              format: 'image/jpeg',
              quality: target?.quality ?? FULL_QUALITY,
            },
          },
  ];
}

/** The size limit the photo's layers chose, in bytes; null when they chose none. */
export function sizeLimitOf(photo: Photo): number | null {
  const own = outputSettingsOf(photo);
  return own?.mode === 'size' ? Number(own.targetKB) * 1000 : null;
}

const made = new WeakMap<Blob, Map<string, Promise<RenderedFile>>>();
let runs = 0;

/**
 * The file a photo's output saves as for `saveFor`, made once per output:
 * in `type` when asked (an export's JPEG, PNG or WebP), else as its steps
 * chose. Full size in its own format is the output itself.
 */
export const fileFor = (
  photo: Photo,
  output: Blob,
  saveFor: SaveFor,
  type?: ImageFormat,
): Promise<Blob> =>
  madeFileFor(photo, output, saveFor, type).then(({ blob }) => blob);

/**
 * The file `fileFor` makes, with what its file layer said of it (`note`:
 * a size limit that shrank the picture or wasn't reached). The output
 * itself, when that is the file, has no note here: its photo's result has.
 * An HDR photo's file in a format asked for is always made here: its
 * output may be the file it was opened from, whose front picture is
 * another's.
 */
export function madeFileFor(
  photo: Photo,
  output: Blob,
  saveFor: SaveFor,
  type?: ImageFormat,
  { hdr = false, spare = 0, signal, tell }: FileAsk = {},
): Promise<{ blob: Blob; note?: string }> {
  const own = !type || (output.type === type && !isHdrPhoto(photo));
  if (saveFor === 'original' && own && !spare) {
    const { unmade } = usePhotoStore.getState().results[photo.id] ?? {};
    return unmade
      ? Promise.reject(new Error(unmade))
      : Promise.resolve({ blob: output });
  }
  const settings = outputSettingsOf(photo);
  const steps = stepsFor(
    saveFor === 'original' ? null : TARGETS[saveFor],
    settings && spare
      ? { ...settings, targetKB: Number(settings.targetKB) - spare / 1000 }
      : settings,
    type,
    hdr && isHdrPhoto(photo),
  );
  const key = `${saveFor}:${JSON.stringify(steps)}`;
  let files = made.get(output);
  if (!files) {
    files = new Map();
    made.set(output, files);
  }
  let file = files.get(key);
  if (!file) {
    runs += 1;
    // On the photo's finished picture as the engine has it, not its file.
    file = renderStepsFiles(`save-for:${runs}`, output, steps, {
      from: photo.id,
      signal,
      tell,
    }).then(([first]) => first);
    files.set(key, file);
    file.catch(() => files.delete(key));
  }
  return file;
}
