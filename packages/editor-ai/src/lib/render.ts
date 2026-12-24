import type { ToolContext } from '@photo/director-mcp';
import type { CheckDeps, RenderDeps } from '@photo/director-tools';
import {
  bookPhotos,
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
  isHdrPhoto,
  measureDocument,
  type NotDrawn,
  notDrawnSaid,
  printPhotos,
  proofStep,
  type RenderTelling,
  renderDocument,
  renderSteps,
  slideshowPhotos,
  usePhotoStore,
} from '@photo/editor';

import { sharesLocation } from '../model/agents';

let runs = 0;

/**
 * What a render tells an agent while a long layer (denoise) works: its
 * tiles done of all of them, as the call's progress.
 */
const tellingAgent =
  (context: ToolContext): RenderTelling =>
  ({ done, total }, message) =>
    context.progress(done, total, message);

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

const READABLE = ['image/webp', 'image/jpeg', 'image/png'] as const;

/**
 * A photo's document as a small picture for an agent to look at: rendered
 * apart from the photo (so a proposal shows without touching it), then
 * scaled down and saved as WebP by the engine's own resize and encode.
 */
export const renderForAgent: RenderDeps['render'] = async (
  { photoId, document, longestSide, region, proof },
  context,
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  runs += 1;
  const notIn: NotDrawn[] = [];
  const full = await renderDocument(
    `look:${runs}`,
    photo.source.blob,
    document,
    {
      photoId,
      tell: tellingAgent(context),
      missing: (layers) => notIn.push(...layers),
    },
  );
  const steps = [
    // As it prints, or what will not: a color table over the whole picture.
    ...(proof ? [proofStep(document.layout?.color, proof)] : []),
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
  ];
  const small = await renderSteps(`look:${runs}:small`, full, steps, {
    // A 32-bit file of an HDR photo: its light pressed in, not cut.
    hdr: isHdrPhoto({ ...photo, ...document }),
  });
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

/** Floats (0–1 a channel, past it too) as the bytes an 8-bit file holds and as levels of 255, uncut. */
function measuredOf(part: {
  width: number;
  height: number;
  data: Float32Array;
}) {
  const levels = part.data.map((v) => v * 255);
  return {
    width: part.width,
    height: part.height,
    // Rounded and cut to 0–255 as they are put in.
    data: Uint8ClampedArray.from(levels),
    levels,
  };
}

/**
 * A photo's document rendered apart from the photo and measured by the
 * render worker in floats, for `check` and `sample`: the whole at most
 * `longestSide` on its long side and each part asked, their values past
 * white as the engine has them, with the size of the picture they stand
 * for.
 */
export const pixelsForAgent: CheckDeps['pixels'] = async (
  { photoId, document, longestSide, parts = [] },
  context,
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  runs += 1;
  const all = { x: 0, y: 0, width: 1, height: 1 };
  const { frame, parts: read } = await measureDocument(
    `check:${runs}`,
    photo.source.blob,
    document,
    [{ area: all, longestSide }, ...parts],
    { of: photoId, tell: tellingAgent(context) },
  );
  const [whole, ...rest] = read.map(measuredOf);
  return {
    ...whole,
    frame,
    ...(parts.length ? { parts: rest } : {}),
  };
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

/** Photos exported with settings, as Export makes them, for an agent; saved for the person too with `save`. */
export const exportPhotosForAgent: RenderDeps['exportPhotos'] = async (
  context,
  photoIds,
  settings,
  save,
) => {
  const made = save
    ? await downloadPhotos(photoIds, settings)
    : { ...(await exportPhotos(photoIds, settings)), saved: true };
  if (!made) throw new Error('The photos could not be exported.');
  const blob = await handedTo(context, made.blob);
  return {
    name: made.name,
    mimeType: blob.type || 'application/zip',
    data: await base64Of(blob),
    bytes: blob.size,
    files: made.files,
    ...(made.saved
      ? {}
      : {
          note: 'The person cancelled the save dialog, so nothing was saved for them. Don’t save again unless they ask.',
        }),
  };
};
