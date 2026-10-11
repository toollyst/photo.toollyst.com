import { renderEngine } from '@photo/engine';
import { outputOf, projectFile, usePhotoStore } from '../../../entities/photo';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { createZip } from '../../../shared/lib/zip';
import { downloadBlob } from '../ui/download-button';
import { psdFile } from './psd';
import { fileFor, type ImageFormat, type SaveFor } from './save-for';
import { downloadTilesZip, tileFileName } from './tiles';

/**
 * A photo's results once edits still settling are computed, so a download
 * right after a change saves the change.
 */
async function latestResults(photoId: string) {
  await usePhotoStore.getState().computePhoto(photoId);
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  return photo ? { photo, results: results[photoId] } : null;
}

/** The file a photo saves as: its PDF when it makes one, else its image. */
export async function outputFile(photoId: string): Promise<Blob> {
  const latest = await latestResults(photoId);
  if (!latest) throw new Error('This photo is not open.');
  return (
    latest.results?.document?.blob ??
    outputOf(latest.photo, latest.results).blob
  );
}

/** Saves the photo's PDF, or its image as made for `saveFor`. */
export async function downloadOutput(
  photoId: string,
  saveFor: SaveFor = 'original',
) {
  const latest = await latestResults(photoId);
  if (!latest) return;
  const base = stripExtension(latest.photo.name);
  const document = latest.results?.document;
  if (document) return downloadBlob(document.blob, base);
  const output = outputOf(latest.photo, latest.results).blob;
  downloadBlob(await fileFor(latest.photo, output, saveFor), `${base}-output`);
}

/** What the photo's vector files are made by, by format. */
const VECTOR_FILES = {
  svg: renderEngine.svg,
  pdf: renderEngine.vectorPdf,
} satisfies Record<string, (photoId: string) => Promise<Blob>>;

/**
 * The photo as a vector file (SVG, or a one-page PDF), full size: shapes
 * and paths on top stay vectors, the rest goes in as pictures (the
 * engine's `vectorPlan`).
 */
async function vectorFileOf(photoId: string, format: 'svg' | 'pdf') {
  const latest = await latestResults(photoId);
  if (!latest) throw new Error('This photo is not open.');
  return {
    blob: await VECTOR_FILES[format](photoId),
    name: `${stripExtension(latest.photo.name)}.${format}`,
  };
}

/** Saves the photo as an SVG file. */
export async function downloadSvg(photoId: string) {
  const { blob, name } = await holdingLeave('export', () =>
    vectorFileOf(photoId, 'svg'),
  );
  downloadBlob(blob, stripExtension(name));
}

/**
 * The finished file of a photo, as Download makes it, with its name: the
 * PDF when it makes one, every file of a split output as one ZIP, else the
 * image as made for `saveFor`; with `format` `svg`, the SVG file Download
 * as SVG makes, with `pdf` the same as a vector PDF (one page the size of
 * the photo), with `project` the project file (.toollyst) Save project
 * makes, and with `psd` a Photoshop file of its layers; with an image type
 * (`image/png`…) the image in that format. For an agent that asks for the
 * result, and the export sheet.
 */
export async function exportedFile(
  photoId: string,
  saveFor: SaveFor = 'original',
  format: 'svg' | 'pdf' | 'project' | 'psd' | ImageFormat | null = null,
): Promise<{ blob: Blob; name: string }> {
  if (format === 'svg' || format === 'pdf') {
    return vectorFileOf(photoId, format);
  }
  if (format === 'project') return projectFile(photoId);
  if (format === 'psd') return psdFile(photoId);
  const latest = await latestResults(photoId);
  if (!latest) throw new Error('This photo is not open.');
  const base = stripExtension(latest.photo.name);
  const document = latest.results?.document;
  if (document) {
    return {
      blob: document.blob,
      name: `${base}.${extensionFor(document.blob.type)}`,
    };
  }
  const tiles = latest.results?.tiles ?? [];
  if (tiles.length > 1) {
    const blob = await createZip(
      tiles.map((tile, index) => ({
        name: tileFileName(base, index, tile),
        blob: tile.blob,
      })),
    );
    return { blob, name: `${base}.zip` };
  }
  const output = outputOf(latest.photo, latest.results).blob;
  const blob = await fileFor(
    latest.photo,
    output,
    saveFor,
    format ?? undefined,
  );
  return { blob, name: `${base}-output.${extensionFor(blob.type)}` };
}

/** Saves every file of a split output as one ZIP. */
export async function downloadOutputTiles(photoId: string, baseName: string) {
  const latest = await latestResults(photoId);
  await downloadTilesZip(latest?.results?.tiles ?? [], baseName);
}
