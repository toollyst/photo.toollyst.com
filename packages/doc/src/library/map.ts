import type { GeoPoint } from './distance';

/*
 * The map photos are on, as numbers: Web Mercator, as every street map on
 * the web draws the world, so that what is drawn over one lies where it
 * does. A view is what is in the middle and how near; at zoom 0 the whole
 * world is `WORLD` pixels wide and each step on is twice as large. Pure.
 */

/** How wide the world is at zoom 0, in px (MapLibre's own measure). */
export const WORLD = 512;

/** As near as streets are drawn. */
export const MAX_ZOOM = 19;

/** The map ends here to the north and the south: the world is a square. */
const EDGE = 85.0511287798066;

/** What a map shows: its middle, and how near. */
export type MapView = GeoPoint & { zoom: number };

export type MapSize = { width: number; height: number };

/** A place on the world's square, 0–1 from the west and from the north. */
export type WorldPoint = { x: number; y: number };

const clamp = (value: number, least: number, most: number) =>
  Math.max(least, Math.min(most, value));

/** From 0 to 1, over and over. */
const round = (x: number) => x - Math.floor(x);

export function worldOf({ latitude, longitude }: GeoPoint): WorldPoint {
  const sin = Math.sin((clamp(latitude, -EDGE, EDGE) * Math.PI) / 180);
  return {
    x: longitude / 360 + 0.5,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  };
}

export const placeAt = ({ x, y }: WorldPoint): GeoPoint => ({
  latitude: (360 / Math.PI) * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - 90,
  longitude: round(x) * 360 - 180,
});

/** How wide the world is in a view, in px. */
export const worldWidth = (view: MapView) => WORLD * 2 ** view.zoom;

/** The furthest off a map this large goes: the world once, and no edge past it. */
export const leastZoom = ({ width, height }: MapSize) =>
  Math.log2(Math.max(width, height, 1) / WORLD);

/** A view this map can show: never past the world's top or bottom, nor nearer or further than it goes. */
export function settleView(view: MapView, size: MapSize): MapView {
  const zoom = clamp(view.zoom, leastZoom(size), MAX_ZOOM);
  const { x, y } = worldOf(view);
  const half = size.height / 2 / (WORLD * 2 ** zoom);
  return { ...placeAt({ x, y: clamp(y, half, 1 - half) }), zoom };
}

/** Where a place is on the map, in px from its corner: the nearest of its places round the world. */
export function onMap(
  view: MapView,
  size: MapSize,
  place: GeoPoint,
): { x: number; y: number } {
  const wide = worldWidth(view);
  const middle = worldOf(view);
  const at = worldOf(place);
  return {
    x: (round(at.x - middle.x + 0.5) - 0.5) * wide + size.width / 2,
    y: (at.y - middle.y) * wide + size.height / 2,
  };
}

/** The place under a point of the map. */
export function fromMap(
  view: MapView,
  size: MapSize,
  { x, y }: { x: number; y: number },
): GeoPoint {
  const wide = worldWidth(view);
  const middle = worldOf(view);
  return placeAt({
    x: middle.x + (x - size.width / 2) / wide,
    y: clamp(middle.y + (y - size.height / 2) / wide, 0, 1),
  });
}

/** The map pulled by so many px. */
export const pullMap = (
  view: MapView,
  size: MapSize,
  by: { x: number; y: number },
): MapView =>
  settleView(
    {
      ...fromMap(view, size, {
        x: size.width / 2 - by.x,
        y: size.height / 2 - by.y,
      }),
      zoom: view.zoom,
    },
    size,
  );

/** The map nearer or further, what is under `at` staying there. */
export function zoomMap(
  view: MapView,
  size: MapSize,
  zoom: number,
  at: { x: number; y: number } = { x: size.width / 2, y: size.height / 2 },
): MapView {
  const next = clamp(zoom, leastZoom(size), MAX_ZOOM);
  const under = worldOf(fromMap(view, size, at));
  const wide = WORLD * 2 ** next;
  return settleView(
    {
      ...placeAt({
        x: under.x - (at.x - size.width / 2) / wide,
        y: under.y - (at.y - size.height / 2) / wide,
      }),
      zoom: next,
    },
    size,
  );
}

/** Nearer than this no place is gone to by itself: a street or two about it. */
const NEAR = 15;

/** The view with all of these in it, `room` px in from the edges; null with none. */
export function mapOf(
  places: readonly GeoPoint[],
  size: MapSize,
  room = 48,
): MapView | null {
  if (!places.length) return null;
  const at = places.map(worldOf);
  // Round the world the short way: past the widest gap between two of them.
  const across = at.map(({ x }) => round(x)).sort((a, b) => a - b);
  let west = across[0];
  let gap = across[0] + 1 - (across.at(-1) as number);
  for (let i = 1; i < across.length; i++) {
    if (across[i] - across[i - 1] > gap) {
      gap = across[i] - across[i - 1];
      west = across[i];
    }
  }
  const wide = 1 - gap;
  let top = 1;
  let bottom = 0;
  for (const { y } of at) {
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const fits = (px: number, span: number) =>
    span > 0
      ? Math.log2(Math.max(1, px - 2 * room) / (span * WORLD))
      : Number.POSITIVE_INFINITY;
  const zoom = Math.min(
    NEAR,
    fits(size.width, wide),
    fits(size.height, bottom - top),
  );
  return settleView(
    { ...placeAt({ x: west + wide / 2, y: (top + bottom) / 2 }), zoom },
    size,
  );
}

/** The view with everything within `km` of a place in it. */
export function mapRound(
  place: GeoPoint & { km: number },
  size: MapSize,
  room = 32,
): MapView {
  const half = Math.max(1, Math.min(size.width, size.height) / 2 - room);
  const zoom = Math.log2((half * kmPerPixel({ ...place, zoom: 0 })) / place.km);
  return settleView(
    { latitude: place.latitude, longitude: place.longitude, zoom },
    size,
  );
}

/** How far a px in the middle of the map is, in km. */
export const kmPerPixel = (view: MapView) =>
  (2 * Math.PI * 6371.0088 * Math.cos((view.latitude * Math.PI) / 180)) /
  worldWidth(view);

/**
 * What is within `km` of a place, as the map draws it, in px: round, but
 * larger to the pole's side where the map is.
 */
export function ringOnMap(
  view: MapView,
  size: MapSize,
  place: GeoPoint & { km: number },
): { x: number; y: number }[] {
  const away = Math.min(place.km / 6371.0088, Math.PI);
  const lat = (place.latitude * Math.PI) / 180;
  const lon = (place.longitude * Math.PI) / 180;
  const middle = onMap(view, size, place);
  const wide = worldWidth(view);
  return Array.from({ length: 73 }, (_, i) => {
    const way = (i / 72) * 2 * Math.PI;
    const latitude = Math.asin(
      Math.sin(lat) * Math.cos(away) +
        Math.cos(lat) * Math.sin(away) * Math.cos(way),
    );
    const longitude =
      lon +
      Math.atan2(
        Math.sin(way) * Math.sin(away) * Math.cos(lat),
        Math.cos(away) - Math.sin(lat) * Math.sin(latitude),
      );
    // From the middle, so none of it goes round the other side of the world.
    return {
      x: middle.x + ((longitude - lon) / (2 * Math.PI)) * wide,
      y: onMap(view, size, {
        latitude: (latitude * 180) / Math.PI,
        longitude: (longitude * 180) / Math.PI,
      }).y,
    };
  });
}

/** Whether a place is on what the map shows. */
export function isOnMap(view: MapView, size: MapSize, place: GeoPoint) {
  const { x, y } = onMap(view, size, place);
  return x >= 0 && x <= size.width && y >= 0 && y <= size.height;
}

/** A length a scale bar says, no longer than `most` km: 1, 2 or 5 of a power of ten. */
export function scaleLength(most: number): number {
  const power = 10 ** Math.floor(Math.log10(most));
  const lead = [5, 2, 1].find((each) => each * power <= most) ?? 1;
  return lead * power;
}

/** Which of these places are within `reach` px of a point of the map, the nearest first: their indices. */
export function placesUnder(
  view: MapView,
  size: MapSize,
  places: readonly GeoPoint[],
  at: { x: number; y: number },
  reach: number,
): number[] {
  const near = places.flatMap((place, index) => {
    const { x, y } = onMap(view, size, place);
    const away = Math.hypot(x - at.x, y - at.y);
    return away <= reach ? [{ index, away }] : [];
  });
  return near.sort((a, b) => a.away - b.away).map(({ index }) => index);
}
