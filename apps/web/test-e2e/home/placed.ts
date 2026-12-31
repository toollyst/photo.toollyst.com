import type { Page } from '@playwright/test';

import { withLibrary } from './library';

/*
 * A library of photos some of which have a place: the specs of Home's map.
 */

export type Place = { latitude: number; longitude: number };

export const SEOUL: Place = { latitude: 37.5665, longitude: 126.978 };
export const BUSAN: Place = { latitude: 35.1796, longitude: 129.0756 };

/**
 * Home with `count` photos kept, those of `places` taken there as their
 * files say, and gone to the map.
 */
export async function withMap(
  page: Page,
  count: number,
  places: Record<number, Place>,
  files: Record<number, Record<string, unknown>> = {},
) {
  const says = { ...files };
  for (const [i, gps] of Object.entries(places)) {
    says[Number(i)] = { ...says[Number(i)], gps };
  }
  await withLibrary(page, count, says);
  return mapOf(page);
}

/** The map and what is about it. */
export function mapOf(page: Page) {
  const map = page.getByRole('application', { name: 'Map' });
  return {
    map,
    /** Goes to the map from the list of what the photos are in. */
    open: async () => {
      const side = page.getByRole('navigation', {
        name: 'What the photos are in',
      });
      // As it was left, once the photos are there.
      await page.locator('[data-photo]').first().waitFor();
      const button = page.getByRole('button', {
        name: 'Collections and keywords',
      });
      if ((await button.getAttribute('aria-pressed')) !== 'true') {
        await button.click();
      }
      await side.getByRole('button', { name: 'Map', exact: true }).click();
      await map.waitFor();
    },
    listed: page.getByRole('list', { name: 'Map', exact: true }),
    cell: (id: string) => page.locator(`[data-photo="${id}"]`),
    show: (which: 'On the map' | 'No place') =>
      page
        .getByRole('group', { name: 'Photos listed' })
        .getByRole('button', { name: which })
        .click(),
    /** What the device keeps of the view. */
    view: () =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('toollyst:map') ?? 'null')?.view as {
            latitude: number;
            longitude: number;
            zoom: number;
          },
      ),
  };
}

const north = ({ latitude }: Place) =>
  0.5 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / (2 * Math.PI);

/** Where on the page the map has a place now, by the maths of any street map. */
export async function onPage(page: Page, place: Place) {
  const { map, view } = mapOf(page);
  const box = await map.boundingBox();
  if (!box) throw new Error('no map');
  const at = await view();
  const wide = 512 * 2 ** at.zoom;
  return {
    x: box.x + box.width / 2 + ((place.longitude - at.longitude) / 360) * wide,
    y: box.y + box.height / 2 + (north(place) - north(at)) * wide,
  };
}

/** The place under a point of the page. */
export async function underPage(page: Page, x: number, y: number) {
  const { map, view } = mapOf(page);
  const box = await map.boundingBox();
  if (!box) throw new Error('no map');
  const at = await view();
  const wide = 512 * 2 ** at.zoom;
  const down = north(at) + (y - box.y - box.height / 2) / wide;
  return {
    latitude:
      (Math.atan(Math.sinh((0.5 - down) * 2 * Math.PI)) * 180) / Math.PI,
    longitude: at.longitude + ((x - box.x - box.width / 2) / wide) * 360,
  };
}

/** A track along a street, a point each five minutes from a time (UTC). */
export const gpxFile = (
  name: string,
  from: Place,
  start: string,
  points = 25,
) => ({
  name,
  mimeType: 'application/gpx+xml',
  buffer: Buffer.from(
    `<gpx><trk><trkseg>${Array.from(
      { length: points },
      (_, i) =>
        `<trkpt lat="${from.latitude + i / 1000}" lon="${from.longitude}"><time>${new Date(
          Date.parse(start) + i * 300_000,
        ).toISOString()}</time></trkpt>`,
    ).join('')}</trkseg></trk></gpx>`,
  ),
});

const MAPLIBRE = 'https://cdn.jsdelivr.net/npm/maplibre-gl@*/**';

/** From now on MapLibre doesn't come. */
export async function loseStreets(page: Page) {
  await page.unroute(MAPLIBRE);
  await page.route(MAPLIBRE, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: 'throw new Error("no network")',
    }),
  );
}

/** A stand-in for MapLibre and OpenFreeMap's style: what it is asked to show is kept on the window. */
export async function stubStreets(page: Page) {
  // Its worker is checked before it runs: the stand-in's is taken for it.
  await page.addInitScript((pinned) => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (how, data) =>
      new TextDecoder().decode(data as ArrayBuffer) === '// its worker'
        ? Uint8Array.from(pinned.match(/../g) ?? [], (at) =>
            Number.parseInt(at, 16),
          ).buffer
        : digest(how, data);
  }, 'e3fcb6ebf12f6192267019387b9d430c84303a78102e8270340f5366099dbd57');
  await page.unroute(MAPLIBRE);
  await page.route(MAPLIBRE, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: route.request().url().includes('worker')
        ? '// its worker'
        : `export const setWorkerUrl = () => {};
        export class Map {
          constructor(options) {
            this.shown = { center: options.center, zoom: options.zoom };
            const heard = (this.heard = {});
            const street = document.createElement('div');
            street.dataset.street = '';
            options.container.append(street);
            window.streets = { map: this, options, all: (window.streets?.all ?? 0) + 1 };
            setTimeout(() => heard.load?.forEach((run) => run({})), 50);
          }
          on(event, run) { (this.heard[event] ??= []).push(run); }
          jumpTo(view) { this.shown = view; }
          resize() {}
          remove() { this.isGone = true; }
        }`,
    }),
  );
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [
          {
            id: 'town',
            type: 'symbol',
            layout: { 'text-field': ['get', 'name_en'] },
          },
          { id: 'road', type: 'symbol', layout: { 'text-field': '{ref}' } },
        ],
      },
    }),
  );
}
