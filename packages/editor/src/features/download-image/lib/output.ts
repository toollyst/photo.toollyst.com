import { renderEngine } from '@photo/engine';
import { outputOf, projectFile, usePhotoStore } from '../../../entities/photo';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { createZip } from '../../../shared/lib/zip';
import { downloadBlob } from '../ui/download-button';
import { psdFile } from './psd';
import { saveBlob } from './save';
import { fileFor, type SaveFor } from './save-for';
import { downloadTilesZip, pieceFileName, tileFileName } from './tiles';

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

/**
 * The photo as a vector file, full size: shapes and paths on top stay
 * vectors, the rest goes in as pictures (the engine's `vectorPlan`). A
 * PDF has a page, or a page per artboard; SVG is one file, or a ZIP of a
 * file per artboard.
 */
async function vectorFileOf(
  photoId: string,
  format: 'svg' | 'pdf',
): Promise<{ blob: Blob; name: string }> {
  const latest = await latestResults(photoId);
  if (!latest) throw new Error('This photo is not open.');
  const base = stripExtension(latest.photo.name);
  if (format === 'pdf') {
    return { blob: await renderEngine.vectorPdf(photoId), name: `${base}.pdf` };
  }
  const pages = await renderEngine.svg(photoId);
  if (pages.length === 1) return { blob: pages[0].blob, name: `${base}.svg` };
  const blob = await createZip(
    pages.map((page, index) => ({
      name: pieceFileName(base, index, 'svg', page.name),
      blob: page.blob,
    })),
  );
  return { blob, name: `${base}.zip` };
}

/** Saves the photo as an SVG file, or a ZIP of one per artboard. */
export async function downloadSvg(photoId: string) {
  const { blob, name } = await vectorFileOf(photoId, 'svg');
  saveBlob(blob, name);
}

/**
 * The finished file of a photo, as Download makes it, with its name: the
 * PDF when it makes one, every file of a split output (or of its
 * artboards) as one ZIP, else the image as made for `saveFor`; with
 * `format` `svg`, the SVG Download as SVG makes (a ZIP of one per
 * artboard), with `pdf` the same as a vector PDF (a page the size of the
 * photo, or of each artboard), with `project` the project file
 * (.toollyst) Save project makes, and with `psd` a Photoshop file of its
 * layers. For an agent that asks for the result.
 */
export async function exportedFile(
  photoId: string,
  saveFor: SaveFor = 'original',
  format: 'svg' | 'pdf' | 'project' | 'psd' | null = null,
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
  // One artboard is the file on its own.
  if (tiles.length === 1) {
    return { blob: tiles[0].blob, name: tileFileName(base, 0, tiles[0]) };
  }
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
  const blob = await fileFor(latest.photo, output, saveFor);
  return { blob, name: `${base}-output.${extensionFor(blob.type)}` };
}

/** Saves every file of a split output as one ZIP. */
export async function downloadOutputTiles(photoId: string, baseName: string) {
  const latest = await latestResults(photoId);
  await downloadTilesZip(latest?.results?.tiles ?? [], baseName);
}
