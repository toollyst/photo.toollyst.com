import type { ToolContext } from '@photo/director-mcp';
import type {
  CheckDeps,
  PixelPart,
  Proof,
  RenderDeps,
} from '@photo/director-tools';
import {
  beforeAfterPhotos,
  bookPhotos,
  downloadBeforeAfter,
  downloadBook,
  downloadGallery,
  downloadPhotos,
  downloadPrint,
  downloadSlideshow,
  exportedFile,
  exportPhotos,
  fileWithoutPlace,
  followingProgress,
  galleryPhotos,
  type NotDrawn,
  notDrawnSaid,
  photosFile,
  pictureWithSoon,
  pressHere,
  printPhotos,
  proofStep,
  type RenderTelling,
  renderDocument,
  renderSteps,
  saveWorkVideo,
  slideshowPhotos,
  spotPlates,
  usePhotoStore,
  workVideo,
  workVideoSaid,
} from '@photo/editor';
import { saver } from '@photo/editor/platform';
import {
  type ColorShow,
  inkLimitOf,
  PLATES,
  pickedPixels,
} from '@photo/engine';

import { sharesLocation } from '../model/agents';

let runs = 0;

/**
 * What a render tells an agent while a long layer (denoise) works: its
 * tiles done of all of them, as the call's progress. The same count said
 * again is no progress.
 */
function tellingAgent(context: ToolContext): RenderTelling {
  let last = -1;
  return ({ done, total }, message) => {
    if (done <= last) return;
    last = done;
    context.progress(done, total, message);
  };
}

async function base64Of(blob: Blob): Promise<string> {
  return base64OfBytes(new Uint8Array(await blob.arrayBuffer()));
}

/** Bytes as base64, for an image the model reads. */
export function base64OfBytes(bytes: Uint8Array): string {
  let text = '';
  // In pieces: one call with every byte overflows the argument list.
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

/**
 * A file as the caller may have it (RT-172): an agent the person keeps
 * from where photos were taken gets it with that blanked, in every file
 * of a ZIP too; the person's own file, saved with `save`, is left as made.
 */
async function handedTo(context: ToolContext, blob: Blob): Promise<Blob> {
  return sharesLocation(context) ? blob : fileWithoutPlace(blob);
}

/** The photo as other steps make it, of what models answered before alone: as its Compare draws it, at full size. */
async function keptPicture(
  photoId: string,
  document: Parameters<RenderDeps['render']>[0]['document'],
): Promise<Blob> {
  const picture = await pictureWithSoon(photoId, () => document, undefined, {
    keptOnly: true,
    full: true,
  });
  if (!picture) throw new Error(`There is no photo ${photoId}.`);
  const { width, height } = picture;
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('bitmaprenderer')?.transferFromImageBitmap(picture);
  return canvas.convertToBlob();
}

/** What an agent asks to see of the print, as the engine shows it. */
function showOf(
  proof: Proof,
  { layout }: Parameters<RenderDeps['render']>[0]['document'],
): ColorShow {
  if (proof === 'over') return { over: inkLimitOf(layout?.color) };
  const plate = PLATES.find((each) => each === proof);
  return plate ? { plates: [plate] } : (proof as 'colors' | 'change' | 'gamut');
}

const READABLE = ['image/webp', 'image/jpeg', 'image/png'] as const;

/**
 * A photo's document as a small picture for an agent to look at: rendered
 * apart from the photo (so a proposal shows without touching it), then
 * scaled down and saved as WebP by the engine's own resize and encode.
 */
export const renderForAgent: RenderDeps['render'] = async (
  { photoId, document, longestSide, region, proof, keptOnly },
  context,
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  runs += 1;
  const notIn: NotDrawn[] = [];
  const full = keptOnly
    ? await keptPicture(photoId, document)
    : await renderDocument(`look:${runs}`, photo.source.blob, document, {
        photoId,
        tell: tellingAgent(context),
        missing: (layers) => notIn.push(...layers),
      });
  const small = await renderSteps(`look:${runs}:small`, full, [
    // As it prints, or what will not: a color table over the whole picture.
    ...(proof
      ? [await proofStep(document.layout?.color, showOf(proof, document))]
      : []),
    // A part of it: cut out at full size, so it shows in more detail.
    ...(region
      ? [{ toolId: 'layer:crop', values: { aspect: 'free', area: region } }]
      : []),
    {
      toolId: 'layer:resize',
      values: { mode: 'longest', longest: longestSide, enlarge: false },
    },
    {
      toolId: 'layer:encode',
      values: { format: 'image/webp', quality: 80 },
    },
  ]);
  const type = READABLE.find((each) => each === small.type);
  if (!type) {
    throw new Error('The photo could not be saved as a picture to look at.');
  }
  const bitmap = await createImageBitmap(small);
  const { width, height } = bitmap;
  bitmap.close();
  const said = notDrawnSaid(notIn);
  return {
    data: await base64Of(small),
    mimeType: type,
    width,
    height,
    ...(said ? { note: said.note } : {}),
  };
};

/**
 * A photo's document rendered apart from the photo, as pixels to measure
 * for `check`: scaled down as it is decoded, with the size of the picture
 * it stands for.
 */
export const pixelsForAgent: CheckDeps['pixels'] = async (
  { photoId, document, longestSide, parts = [] },
  context,
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  runs += 1;
  // What is said of its ink is by its own printer.
  await pressHere(document.layout?.color);
  const full = await renderDocument(
    `check:${runs}`,
    photo.source.blob,
    document,
    { photoId, tell: tellingAgent(context) },
  );
  const frame = await createImageBitmap(full);
  try {
    const all: PixelPart = {
      area: { x: 0, y: 0, width: 1, height: 1 },
      longestSide,
    };
    const [whole, ...read] = [all, ...parts].map(
      ({ area, longestSide: most, picked }) => {
        if (picked) return pickedPixels(frame, most, area);
        // On whole pixels, so a part at its own size is the file's pixels.
        const left = Math.round(area.x * frame.width);
        const top = Math.round(area.y * frame.height);
        const across = Math.max(
          1,
          Math.round((area.x + area.width) * frame.width) - left,
        );
        const down = Math.max(
          1,
          Math.round((area.y + area.height) * frame.height) - top,
        );
        const scale = Math.min(1, most / Math.max(across, down));
        const width = Math.max(1, Math.round(across * scale));
        const height = Math.max(1, Math.round(down * scale));
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('No 2D canvas to measure the photo on.');
        context.drawImage(frame, left, top, across, down, 0, 0, width, height);
        return {
          width,
          height,
          data: context.getImageData(0, 0, width, height).data,
        };
      },
    );
    return {
      ...whole,
      frame: { width: frame.width, height: frame.height },
      ...(parts.length ? { parts: read } : {}),
    };
  } finally {
    frame.close();
  }
};

/** How much of each ink of its own a document's plates have, for `sample`. */
export const inksForAgent: CheckDeps['inksIn'] = async (
  photoId,
  document,
  parts,
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  const drawn = await spotPlates({ ...photo, ...document });
  if (!drawn) return null;
  const { width, height, plates } = drawn;
  const edge = (at: number, side: number) =>
    Math.min(side, Math.max(0, Math.round(at * side)));
  return parts.map(({ x, y, width: across, height: down }) => {
    const [left, right] = [edge(x, width), edge(x + across, width)];
    const [top, bottom] = [edge(y, height), edge(y + down, height)];
    const pixels = Math.max(1, (right - left) * (bottom - top));
    return Object.fromEntries(
      plates.map(({ name, data }) => {
        let sum = 0;
        for (let row = top; row < bottom; row++) {
          for (let at = left; at < right; at++) sum += data[row * width + at];
        }
        return [name, Math.round(sum / pixels / 2.55)];
      }),
    );
  });
};

/** The photo's finished file, as Download makes it, for an agent. */
export const exportForAgent: RenderDeps['exportFile'] = async (
  context,
  photoId,
  saveFor,
  format,
  bits,
) => {
  // A long layer still at work (denoise at full size) is waited on, its
  // tiles told as the call's progress.
  const { blob, name, missing, smaller } = await followingProgress(
    photoId,
    tellingAgent(context),
    exportedFile(photoId, saveFor, format, bits, {
      place: sharesLocation(context),
      answers: false,
    }),
  );
  return {
    name,
    mimeType: blob.type || 'application/octet-stream',
    data: await base64Of(blob),
    bytes: blob.size,
    ...(missing?.length ? { missing } : {}),
    ...(smaller ? { note: smaller.note } : {}),
  };
};

/** Photos printed to a file, as Print makes it, for an agent; saved for the person too with `save`. */
export const printPhotosForAgent: RenderDeps['printPhotos'] = async (
  context,
  photoIds,
  settings,
  save,
) => {
  const made = save
    ? await downloadPrint(photoIds, settings)
    : await printPhotos(photoIds, settings);
  if (!made) throw new Error('The photos could not be printed.');
  const blob = await handedTo(context, made.blob);
  return {
    name: made.name,
    mimeType: blob.type || 'application/octet-stream',
    data: await base64Of(blob),
    bytes: blob.size,
    pages: made.pages,
    ...(made.smaller ? { smaller: made.smaller.note } : {}),
  };
};

/** Photos laid out as a book, as Book makes it, for an agent; saved for the person too with `save`. */
export const bookPhotosForAgent: RenderDeps['bookPhotos'] = async (
  context,
  photoIds,
  settings,
  save,
) => {
  const made = save
    ? await downloadBook(photoIds, settings)
    : await bookPhotos(photoIds, settings);
  if (!made) throw new Error('The book could not be made.');
  const blob = await handedTo(context, made.blob);
  return {
    name: made.name,
    mimeType: blob.type || 'application/octet-stream',
    data: await base64Of(blob),
    bytes: blob.size,
    pages: made.pages,
    ...(made.smaller ? { smaller: made.smaller.note } : {}),
  };
};

/** Photos before and after in one picture each, for an agent; saved for the person too with `save`. */
export const beforeAfterForAgent: RenderDeps['beforeAfterPhotos'] = async (
  context,
  photoIds,
  settings,
  save,
) => {
  const made = save
    ? await downloadBeforeAfter(photoIds, settings)
    : await beforeAfterPhotos(photoIds, settings);
  if (!made) throw new Error('Before and after could not be made.');
  const blob = await handedTo(context, made.blob);
  return {
    name: made.name,
    mimeType: blob.type || 'application/octet-stream',
    data: await base64Of(blob),
    bytes: blob.size,
    photos: made.photos,
    ...(made.smaller ? { smaller: made.smaller.note } : {}),
  };
};

/** Photos made into a web gallery, as Web makes it, for an agent; saved for the person too with `save`. */
export const galleryPhotosForAgent: RenderDeps['galleryPhotos'] = async (
  context,
  photoIds,
  settings,
  save,
) => {
  const made = save
    ? await downloadGallery(photoIds, settings)
    : await galleryPhotos(photoIds, settings);
  if (!made) throw new Error('The web gallery could not be made.');
  const blob = await handedTo(context, made.blob);
  return {
    name: made.name,
    mimeType: 'application/zip',
    data: await base64Of(blob),
    bytes: blob.size,
    photos: made.photos,
    files: made.files,
    ...(made.smaller ? { smaller: made.smaller.note } : {}),
  };
};

/** Photos made into a slideshow, as Slideshow makes it, for an agent; saved for the person too with `save`. */
export const slideshowPhotosForAgent: RenderDeps['slideshowPhotos'] = async (
  context,
  photoIds,
  settings,
  save,
  music,
) => {
  const sound = music
    ? new Blob(
        [Uint8Array.from(atob(music.data), (char) => char.charCodeAt(0))],
        { type: music.mimeType },
      )
    : undefined;
  const made = save
    ? await downloadSlideshow(photoIds, settings, sound)
    : await slideshowPhotos(photoIds, settings, sound);
  if (!made) throw new Error('The slideshow could not be made.');
  const blob = await handedTo(context, made.blob);
  return {
    name: made.name,
    mimeType: blob.type || 'application/octet-stream',
    data: await base64Of(blob),
    bytes: blob.size,
    slides: made.slides,
    seconds: made.seconds,
    ...(made.smaller ? { smaller: made.smaller.note } : {}),
  };
};

/** How a photo was made, as a video, for an agent. */
export const workVideoForAgent: RenderDeps['workVideo'] = async (
  context,
  photoId,
  settings,
  save,
) => {
  const made = save
    ? await saveWorkVideo(photoId, settings)
    : await workVideo(photoId, settings);
  if (!made) throw new Error('The video was stopped, or not saved.');
  const blob = await handedTo(context, made.blob);
  const said = workVideoSaid(made);
  return {
    name: made.name,
    mimeType: blob.type,
    data: await base64Of(blob),
    bytes: blob.size,
    seconds: made.seconds,
    edits: made.edits,
    ...(said ? { note: said.note } : {}),
  };
};

/** The largest file handed to an agent (the tools' own). */
const MAX_HANDED = 20 * 1024 * 1024;

/**
 * A library's file for an agent. Who is in the photos never goes to one,
 * and where they were taken only to one the person shares it with.
 */
export const exportLibraryForAgent: RenderDeps['exportLibrary'] = async (
  context,
  ids,
  save,
) => {
  if (!sharesLocation(context)) {
    throw new Error(
      'The file says where the photos were taken, which the person doesn’t share with you: they can export it themselves (Import › Export the library).',
    );
  }
  const made = await photosFile({ ids, people: false });
  if (!made.count) throw new Error('There are no such works in Recent.');
  if (save) await saver().save(made.file, made.name);
  return {
    name: made.name,
    mimeType: 'application/vnd.toollyst.photos+zip',
    data: made.file.size > MAX_HANDED ? '' : await base64Of(made.file),
    bytes: made.file.size,
    photos: made.count,
  };
};

/** Photos exported with settings, as Export makes them, for an agent; saved for the person too with `save`. */
export const exportPhotosForAgent: RenderDeps['exportPhotos'] = async (
  context,
  photoIds,
  settings,
  save,
) => {
  const made = save
    ? await downloadPhotos(photoIds, settings)
    : await exportPhotos(photoIds, settings);
  if (!made) throw new Error('The photos could not be exported.');
  const blob = await handedTo(context, made.blob);
  return {
    name: made.name,
    mimeType: blob.type || 'application/zip',
    data: await base64Of(blob),
    bytes: blob.size,
    files: made.files,
  };
};
