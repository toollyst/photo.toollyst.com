#!/usr/bin/env node

// Makes `packages/engine/src/type-worker/faces.bin`: how the Latin letters of
// Google's families look, in little, for the type worker to say which few a
// line of a photo may be set in (`reading/faces.ts` reads it).
//
//   node scripts/font-faces.mjs <a folder to keep the downloaded fonts in>
//
// Only when Google's list changes: 2,666 files, about 60 MB. Needs Playwright's
// Chromium, which draws the letters.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'packages/engine/src/type-worker/faces.bin');
const LIST =
  'https://cdn.jsdelivr.net/npm/google-font-metadata@6.0.8/data/api-response.json';
const LIST_SHA256 =
  '2a6c23d5711386e9dd9c756a3c12f863b2f4056036614367646b6998c66c1f4e';
const LETTERS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?&-:%@/'+";
/** A letter's ink on so many cells across and down, as a mean and so many ways of differing from it. */
const CELLS = 16;
const PARTS = 8;
/** Letters two faces are told apart by, where they lie on the line, and how alike they are the same face. */
const TELLING = 'AEGMRSaegkrsty0258';
const EM_CELLS = 20;
const SAME = 0.985;
/** The scripts a family of Latin letters may have besides. */
const LATIN =
  /^(latin|latin-ext|cyrillic|cyrillic-ext|greek|greek-ext|vietnamese)$/;

const folder = process.argv[2];
if (!folder) throw new Error('Say which folder to keep the fonts in.');
mkdirSync(folder, { recursive: true });
const { chromium } = createRequire(join(ROOT, 'apps/web/package.json'))(
  'playwright',
);

const slug = ([family, weight]) =>
  `${family.toLowerCase().replaceAll(' ', '-')}-${weight}`;

async function bytesOf(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} for ${url}`);
  return Buffer.from(await answer.arrayBuffer());
}

/** The families, with a regular and a bold weight of each, their files here. */
async function facesHere() {
  const list = await bytesOf(LIST);
  if (createHash('sha256').update(list).digest('hex') !== LIST_SHA256) {
    throw new Error('The list of families is not the one expected.');
  }
  const families = JSON.parse(list);
  const faces = families.flatMap(({ family, variants, subsets }) => {
    if (!subsets.includes('latin')) return [];
    const weights = variants
      .filter((variant) => !variant.endsWith('italic'))
      .map((variant) => Number.parseInt(variant, 10) || 400);
    const nearest = (asked, of) =>
      of.reduce((best, each) =>
        Math.abs(each - asked) < Math.abs(best - asked) ? each : best,
      );
    if (!weights.length) return [];
    const regular = nearest(400, weights);
    const heavy = weights.filter((weight) => weight >= 600);
    return [
      [family, regular],
      ...(regular <= 500 && heavy.length
        ? [[family, nearest(700, heavy)]]
        : []),
    ];
  });
  const here = [];
  const waiting = [...faces.entries()];
  const fetching = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [i, face] = next;
      const file = join(folder, `${slug(face)}.woff2`);
      const id = slug([face[0], '']).slice(0, -1);
      if (!existsSync(file)) {
        try {
          writeFileSync(
            file,
            await bytesOf(
              `https://cdn.jsdelivr.net/fontsource/fonts/${id}@latest/latin-${face[1]}-normal.woff2`,
            ),
          );
        } catch {
          continue;
        }
      }
      here.push([i, face]);
    }
  };
  await Promise.all(Array.from({ length: 8 }, fetching));
  return {
    faces: here.sort((a, b) => a[0] - b[0]).map(([, face]) => face),
    more: new Map(
      families.map(({ family, subsets }) => [
        family,
        subsets.filter((script) => !LATIN.test(script)).length,
      ]),
    ),
  };
}

/** In the page: some faces' letters, each its ink alone, and where they lie on the line. */
async function drawn([faces, letters, telling, cells, em]) {
  const FINE = 4;
  const board = (count, side) => {
    const canvas = new OffscreenCanvas(side * FINE * count, side * FINE);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const clear = () => {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.fillStyle = '#000';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#fff';
    };
    const inCell = (i, draw) => {
      context.save();
      context.beginPath();
      context.rect(i * side * FINE, 0, side * FINE, side * FINE);
      context.clip();
      draw(i * side * FINE);
      context.restore();
    };
    /** Each cell's mean, a letter after another. */
    const read = () => {
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const out = new Uint8Array(count * side * side);
      for (let i = 0; i < out.length; i++) {
        const x = i % side;
        const y = Math.floor(i / side) % side;
        const letter = Math.floor(i / (side * side));
        let sum = 0;
        for (let dy = 0; dy < FINE; dy++)
          for (let dx = 0; dx < FINE; dx++)
            sum +=
              data[
                ((y * FINE + dy) * canvas.width +
                  (letter * side + x) * FINE +
                  dx) *
                  4
              ];
        out[i] = sum / (FINE * FINE);
      }
      return out;
    };
    return { context, clear, inCell, read };
  };
  const ink = board(letters.length, cells);
  const line = board(telling.length, em);
  const text = (bytes) => {
    let said = '';
    for (let i = 0; i < bytes.length; i += 8192)
      said += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(said);
  };
  const near = (value, least, most) =>
    Math.max(least, Math.min(most, Math.round(value)));
  const told = [];
  for (const file of faces) {
    const face = new FontFace('looked at', `url(/${file}.woff2)`);
    try {
      await face.load();
    } catch {
      told.push(null);
      continue;
    }
    document.fonts.add(face);
    ink.clear();
    ink.context.font = '640px "looked at"';
    const advance = [];
    const bounds = [];
    [...letters].forEach((letter, i) => {
      const m = ink.context.measureText(letter);
      const left = -m.actualBoundingBoxLeft;
      const right = m.actualBoundingBoxRight;
      const up = m.actualBoundingBoxAscent;
      const down = m.actualBoundingBoxDescent;
      // In 64ths of an em.
      advance.push(near(m.width / 10, 0, 255));
      bounds.push(
        ...[left, right, up, down].map((v) => near(v / 10, -128, 127)),
      );
      if (!(right > left) || !(up + down > 0)) return;
      const across = (cells * FINE) / (right - left);
      const along = (cells * FINE) / (up + down);
      ink.inCell(i, (x) => {
        ink.context.setTransform(
          across,
          0,
          0,
          along,
          x - left * across,
          up * along,
        );
        ink.context.fillText(letter, 0, 0);
      });
    });
    line.clear();
    line.context.font = `${16 * FINE}px "looked at"`;
    [...telling].forEach((letter, i) => {
      line.inCell(i, (x) =>
        line.context.fillText(letter, x + 2 * FINE, 15 * FINE),
      );
    });
    document.fonts.delete(face);
    told.push({
      advance,
      bounds,
      shapes: text(ink.read()),
      telling: text(line.read()),
    });
  }
  return told;
}

/** Each face drawn, those that can't be left out. */
async function lookAt(faces) {
  const server = createServer((asked, answer) => {
    if (asked.url === '/') return answer.end('<!doctype html>');
    try {
      return answer.end(readFileSync(join(folder, asked.url.slice(1))));
    } catch {
      answer.statusCode = 404;
      return answer.end();
    }
  }).listen(0);
  await new Promise((there) => server.once('listening', there));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${server.address().port}/`);
  const told = [];
  for (let i = 0; i < faces.length; i += 40) {
    const some = faces.slice(i, i + 40);
    const looks = await page.evaluate(drawn, [
      some.map(slug),
      LETTERS,
      TELLING,
      CELLS,
      EM_CELLS,
    ]);
    looks.forEach((look, k) => {
      if (!look) return;
      told.push({
        ...look,
        face: some[k],
        shapes: Buffer.from(look.shapes, 'base64'),
        telling: Buffer.from(look.telling, 'base64'),
      });
    });
    process.stdout.write(`\r${Math.min(i + 40, faces.length)} faces drawn`);
  }
  await browser.close();
  server.close();
  return told;
}

/** One face of those that look the same: one offered first, else a family for Latin alone, else the shortest name. */
function apart(looks, more) {
  const offered = new Set(
    [
      ...readFileSync(
        join(ROOT, 'packages/engine/src/layers/text/fonts.ts'),
        'utf8',
      ).matchAll(/font\('\w+', '([^']+)'/g),
    ].map(([, family]) => family),
  );
  const rank = ({ face: [family] }) => [
    offered.has(family) ? 0 : 1,
    // Google lists every script's letters under these two.
    /^Noto (Sans|Serif)$/.test(family) || !more.get(family) ? 0 : 1,
    family.length,
  ];
  const byRank = looks
    .map((look, i) => ({ look, i, rank: rank(look) }))
    .sort((a, b) => {
      const at = a.rank.findIndex((each, k) => each !== b.rank[k]);
      return at < 0 ? a.i - b.i : a.rank[at] - b.rank[at];
    });
  const kept = [];
  for (const { look, i } of byRank) {
    let size = 0;
    for (const value of look.telling) size += value * value;
    size = Math.sqrt(size);
    // Letters it has none of.
    if (size < 500) continue;
    const own = Float32Array.from(look.telling, (value) => value / size);
    const like = (other) => {
      let sum = 0;
      for (let p = 0; p < own.length; p++) sum += own[p] * other[p];
      return sum;
    };
    if (kept.some((other) => like(other.own) > SAME)) continue;
    kept.push({ i, own });
  }
  return kept.map(({ i }) => i).sort((a, b) => a - b);
}

/** The ways vectors differ most, `count` of them, each as long as one: the largest eigenvectors of what they share. */
function waysOf(rows, size, count) {
  const shared = new Float64Array(size * size);
  for (const row of rows)
    for (let a = 0; a < size; a++)
      for (let b = 0; b < size; b++) shared[a * size + b] += row[a] * row[b];
  const ways = [];
  for (let way = 0; way < count; way++) {
    let now = Float64Array.from({ length: size }, (_, i) =>
      Math.sin(1 + i * (way + 1)),
    );
    for (let turn = 0; turn < 400; turn++) {
      const next = new Float64Array(size);
      for (let a = 0; a < size; a++)
        for (let b = 0; b < size; b++) next[a] += shared[a * size + b] * now[b];
      for (const known of ways) {
        const along = next.reduce((sum, v, i) => sum + v * known[i], 0);
        for (let i = 0; i < size; i++) next[i] -= along * known[i];
      }
      const long = Math.sqrt(next.reduce((sum, v) => sum + v * v, 0)) || 1;
      for (let i = 0; i < size; i++) next[i] /= long;
      const moved = next.reduce((sum, v, i) => sum + Math.abs(v - now[i]), 0);
      now = next;
      if (moved < 1e-6) break;
    }
    ways.push(now);
  }
  return ways;
}

/** The table, as `readFaceTable` reads it. */
function tableOf(looks) {
  const size = CELLS * CELLS;
  const count = LETTERS.length;
  const mean = new Uint8Array(count * size);
  const basis = new Int8Array(count * PARTS * size);
  const scale = new Float32Array(count * PARTS);
  const scores = new Int8Array(looks.length * count * PARTS);
  for (let c = 0; c < count; c++) {
    const rows = looks.map(({ shapes }) =>
      Float32Array.from(shapes.subarray(c * size, (c + 1) * size)),
    );
    for (let p = 0; p < size; p++) {
      mean[c * size + p] = Math.round(
        rows.reduce((sum, row) => sum + row[p], 0) / rows.length,
      );
      for (const row of rows) row[p] -= mean[c * size + p];
    }
    for (const [j, way] of waysOf(rows, size, PARTS).entries()) {
      const most = way.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      for (let p = 0; p < size; p++)
        basis[(c * PARTS + j) * size + p] = Math.round((way[p] / most) * 127);
      const along = rows.map(
        (row) => (way.reduce((sum, v, p) => sum + v * row[p], 0) * most) / 127,
      );
      const far = along.map(Math.abs).sort((a, b) => a - b);
      const one = Math.max(
        far[Math.floor((far.length - 1) * 0.997)] / 127,
        1e-9,
      );
      scale[c * PARTS + j] = one;
      along.forEach((v, f) => {
        scores[(f * count + c) * PARTS + j] = Math.max(
          -127,
          Math.min(127, Math.round(v / one)),
        );
      });
    }
    process.stdout.write(`\r${c + 1} of ${count} letters`);
  }
  const said = JSON.stringify({
    letters: LETTERS,
    cells: CELLS,
    parts: PARTS,
    faces: looks.map(({ face }) => face),
  });
  // The numbers after it start on a whole four bytes.
  const head = Buffer.from(
    said.padEnd(said.length + ((4 - (said.length % 4)) % 4)),
  );
  const long = Buffer.alloc(4);
  long.writeUInt32LE(head.length);
  return Buffer.concat([
    long,
    head,
    Buffer.from(scale.buffer),
    mean,
    Buffer.from(basis.buffer),
    Buffer.from(scores.buffer),
    Uint8Array.from(looks.flatMap(({ advance }) => advance)),
    Buffer.from(Int8Array.from(looks.flatMap(({ bounds }) => bounds)).buffer),
  ]);
}

const { faces, more } = await facesHere();
console.log(`${faces.length} faces here`);
const looks = await lookAt(faces);
const kept = apart(looks, more).map((i) => looks[i]);
console.log(`\n${kept.length} of them told apart`);
const table = tableOf(kept);
writeFileSync(OUT, table);
console.log(`\n${table.length} bytes in ${OUT}`);
