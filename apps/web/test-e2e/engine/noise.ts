import { deflateSync } from 'node:zlib';
import type { Page } from '@playwright/test';

import { crc32, stubDenoiseModel, type TestFile } from '../fixtures';

/*
 * AI noise reduction with a stand-in model that blurs each tile: a photo
 * whose colors say where a tile was cut from it, and a model that answers
 * when the test says.
 */

/** 24 MP, as G5 measures: 117 tiles of 512 at full size, 15 on the 2048 px copy. */
export const WIDTH = 6000;
export const HEIGHT = 4000;
export const COPY_TILES = 15;
export const FULL_TILES = 117;

const chunk = (type: string, data: Buffer) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
};

/**
 * A photo as red as it is far across, as green as it is far down, its blue
 * a noise of single pixels (128 ± 60) the stand-in model takes out.
 */
export function noisyPhoto(
  width = WIDTH,
  height = HEIGHT,
  name = 'noisy.png',
): TestFile {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = 1 + width * 3;
  const rows = [0, 1].map((odd) => {
    const row = Buffer.alloc(stride);
    for (let x = 0; x < width; x++) {
      row[1 + x * 3] = (x * 255) / width;
      row[3 + x * 3] = 128 + ((x + odd) % 2 ? 60 : -60);
    }
    return row;
  });
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = rows[y % 2];
    const green = (y * 255) / height;
    for (let at = 2; at < stride; at += 3) row[at] = green;
    row.copy(pixels, y * stride);
  }
  return {
    name,
    mimeType: 'image/png',
    buffer: Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(pixels, { level: 1 })),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  };
}

/** A tile the model was given: the middle of it in the photo, 0–1. */
export type TileAsked = { x: number; y: number };

/**
 * The noise model, answering at once (or `each` ms after it is asked), or
 * held until the test lets tiles through. Call before the page opens.
 */
export async function noiseModel(
  page: Page,
  { held = false, each = 0, also = [] as string[] } = {},
) {
  const tiles: TileAsked[] = [];
  const others: string[] = [];
  /** How many tiles may come back in all. */
  let through = held ? 0 : Number.POSITIVE_INFINITY;
  const waiting: (() => void)[] = [];
  const { downloads } = await stubDenoiseModel(page, {
    also,
    async ran({ model, means }) {
      if (!model.startsWith('scunet')) {
        others.push(model);
        return;
      }
      tiles.push({ x: means[0], y: means[1] });
      const mine = tiles.length;
      while (mine > through) await new Promise<void>((go) => waiting.push(go));
      if (each) await new Promise((done) => setTimeout(done, each));
    },
  });
  return {
    /** The tiles the model was given so far, in order. */
    tiles,
    /** Runs of other models kept beside it, by id. */
    others,
    downloads,
    /** Lets `count` tiles more come back; all of them, when not said. */
    let(count = Number.POSITIVE_INFINITY) {
      through += count;
      for (const go of waiting.splice(0)) go();
    },
    /** Holds every tile given from now on. */
    hold() {
      through = tiles.length;
    },
  };
}

export type Progress = {
  done: number;
  total: number;
  left?: number;
  message: string | null;
};

type Host = {
  __photoE2E: {
    photoProgress(photoId: string): Progress | null;
    limitMemory(bytes: number): void;
  };
};

/** How far the photo's long layer is, as the stage shows it. */
export const progressOf = (page: Page, photoId: string) =>
  page.evaluate(
    (id) => (window as unknown as Host).__photoE2E.photoProgress(id),
    photoId,
  );

export const limitMemory = (page: Page, bytes: number) =>
  page.evaluate(
    (most) => (window as unknown as Host).__photoE2E.limitMemory(most),
    bytes,
  );
