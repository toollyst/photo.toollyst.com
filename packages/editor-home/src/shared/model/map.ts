import {
  type GeoPoint,
  isOnMap,
  type LibraryItem,
  type MapSize,
  type MapView,
  mapOf,
  mapRound,
  placeOf,
  settleView,
  type TrackPoint,
} from '@photo/doc';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/*
 * Home's map of its photos: what it shows, and what is being done on it. The
 * view and whether the streets are on are kept on the device; the rest lasts
 * until the window goes.
 */

/** A tracklog looked at on the map before photos are placed by it. */
export type MapTrack = {
  names: string[];
  points: TrackPoint[];
  /** How far ahead of UTC the camera's clock was, in minutes. */
  clock: number;
  /** Photos with a place are placed again too. */
  replace: boolean;
};

/** A place being kept, its middle the map's: a new one, or one kept already. */
export type MapSaving = { id: string | null; name: string; km: number };

type MapState = {
  /** Null until the map is there to fit its photos. */
  view: MapView | null;
  /** The view once the hand rests: what the list beside it goes by. */
  rested: MapView | null;
  size: MapSize;
  /** What is listed beside the map: the photos on what shows, or those with no place. */
  list: 'here' | 'none';
  /** Streets, from the network. Off until the person turns them on. */
  streets: boolean;
  /** The next press of the map puts the photos picked there. */
  placing: boolean;
  /** The photo of the list the pointer is on: its dot stands out. */
  pointed: string | null;
  track: MapTrack | null;
  saving: MapSaving | null;
  /** How much of the top of the photos' scroller the map keeps, in px. */
  over: number;
};

export const useMap = create<MapState>()(() => ({
  view: null,
  rested: null,
  size: { width: 0, height: 0 },
  list: 'here',
  streets: false,
  placing: false,
  pointed: null,
  track: null,
  saving: null,
  over: 0,
}));

const { getState: now, setState: set } = useMap;

const SETTING = 'toollyst:map';
const REST_MS = 120;

function keep() {
  const { view, streets } = now();
  try {
    settings().set(SETTING, JSON.stringify({ view, streets }));
  } catch {
    // The device refuses to remember: it lasts until the window goes.
  }
}

/** The view and the streets as they were left; called once the page is there. */
export function loadMap() {
  try {
    const kept = JSON.parse(settings().get(SETTING) ?? 'null');
    const { latitude, longitude, zoom } = kept?.view ?? {};
    const isView =
      Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && zoom >= 0;
    set({
      streets: kept?.streets === true,
      ...(isView && !now().view ? { view: { latitude, longitude, zoom } } : {}),
    });
  } catch {
    // Not kept, or not ours: as it comes.
  }
}

let resting: ReturnType<typeof setTimeout> | undefined;

/** Goes somewhere. What is beside the map follows once the hand rests. */
export function viewMap(view: MapView) {
  const { size } = now();
  set({ view: size.width ? settleView(view, size) : view });
  clearTimeout(resting);
  resting = setTimeout(() => {
    set({ rested: now().view });
    keep();
  }, REST_MS);
}

/** The map is this large now. The first time, every photo with a place is on it. */
export function sizeMap(size: MapSize, places: readonly GeoPoint[]) {
  if (!size.width || !size.height) return;
  const { view, saving, rested } = now();
  const first = view ??
    mapOf(places, size) ?? { latitude: 20, longitude: 0, zoom: 0 };
  // Asked for before the map was there to say how near.
  const next = settleView(
    saving?.id && !rested ? mapRound({ ...first, km: saving.km }, size) : first,
    size,
  );
  set({ size, view: next, rested: next });
  keep();
}

/** Every one of these is on the map. */
export function showPlaces(places: readonly GeoPoint[]) {
  const view = mapOf(places, now().size);
  if (view) viewMap(view);
}

export function turnStreets(isOn: boolean) {
  set({ streets: isOn });
  keep();
}

/** Starts to keep a place: what the middle of the map is of. */
export function savePlace(saving: MapSaving | null, place?: GeoPoint) {
  set({ saving, placing: false });
  if (!saving || !place) return;
  const { size, view } = now();
  if (size.width) viewMap(mapRound({ ...place, km: saving.km }, size));
  // Not drawn yet: nearer once it is.
  else set({ view: { ...place, zoom: view?.zoom ?? 10 }, rested: null });
}

/** Whether a photo has a place, and the map shows it now. */
export const isHere = (
  { info, file }: Pick<LibraryItem, 'info' | 'file'>,
  view: MapView,
  size: MapSize,
) => {
  const place = placeOf(info, file);
  return !!place && isOnMap(view, size, place);
};
