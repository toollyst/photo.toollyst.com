import type { MapView } from '@photo/doc';
import { cdnConfig } from '@photo/editor';
import { importCode, workerCode } from '@photo/engine';

/*
 * The streets under the map, from the network: MapLibre GL, loaded from the
 * CDN once they are turned on, drawing OpenFreeMap's tiles. It only draws:
 * the map's own view says where, so with no network everything else stays.
 */

/** What of MapLibre's is used. */
type MapLibre = {
  setWorkerUrl: (url: string) => void;
  Map: new (options: object) => MapLibreMap;
};

type MapLibreMap = {
  on: (event: string, run: (event: { error?: Error }) => void) => void;
  jumpTo: (view: { center: [number, number]; zoom: number }) => void;
  resize: () => void;
  remove: () => void;
};

type Style = {
  layers: { type: string; layout?: Record<string, unknown> }[];
};

let library: Promise<MapLibre> | null = null;

async function readLibrary(): Promise<MapLibre> {
  const { module, worker, workerSha256 } = cdnConfig.maplibre;
  const [found, code] = await Promise.all([
    importCode<MapLibre>(module),
    workerCode(worker, workerSha256),
  ]);
  found.setWorkerUrl(code);
  return found;
}

function loadLibrary(): Promise<MapLibre> {
  library ??= readLibrary();
  library.catch(() => {
    library = null;
  });
  return library;
}

/** The style with its names in the reader's language, where the map has them. */
export function namedIn(style: Style, language: string): Style {
  const name = [
    'coalesce',
    ['get', `name:${language}`],
    ...(language === 'en' ? [['get', 'name:latin']] : []),
    ['get', 'name'],
  ];
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const text = layer.layout?.['text-field'];
      return layer.type === 'symbol' &&
        text &&
        /name/.test(JSON.stringify(text))
        ? { ...layer, layout: { ...layer.layout, 'text-field': name } }
        : layer;
    }),
  };
}

export type Streets = {
  show: (view: MapView) => void;
  resize: () => void;
  remove: () => void;
};

/**
 * Draws the streets in an element. `onState`: whether they are there to be
 * seen, or the network doesn't give them.
 */
export async function drawStreets(
  element: HTMLElement,
  view: MapView,
  { isDark, language }: { isDark: boolean; language: string },
  onState: (state: 'shown' | 'failed') => void,
  signal: AbortSignal,
): Promise<Streets> {
  const [{ Map: StreetMap }, style] = await Promise.all([
    loadLibrary(),
    fetch(isDark ? cdnConfig.streets.dark : cdnConfig.streets.light, {
      signal,
    }).then((answer) => {
      if (!answer.ok) throw new Error(`The map says ${answer.status}.`);
      return answer.json() as Promise<Style>;
    }),
  ]);
  signal.throwIfAborted();
  const map = new StreetMap({
    container: element,
    style: namedIn(style, language),
    center: [view.longitude, view.latitude],
    zoom: view.zoom,
    interactive: false,
    attributionControl: false,
  });
  map.on('load', () => onState('shown'));
  // A tile that came after all: they are there again.
  map.on('idle', () => onState('shown'));
  map.on('error', ({ error }) => {
    // A place it has no tile of is the sea.
    if (!/404/.test(String(error))) onState('failed');
  });
  return {
    show: ({ latitude, longitude, zoom }) =>
      map.jumpTo({ center: [longitude, latitude], zoom }),
    resize: () => map.resize(),
    remove: () => map.remove(),
  };
}
