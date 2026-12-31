import type { GeoPoint } from './distance';
import { readGeoPoint } from './library';

/*
 * A place as people write it down or copy it: degrees as numbers, degrees
 * with minutes and seconds, with their letters before or after, and the
 * links map sites and apps give. Pure: a link is read, never opened.
 */

const NUMBER = '[-+]?\\d+(?:\\.\\d+)?';
const PAIR = `(${NUMBER})(?:,|%2C|\\+|\\s)+(${NUMBER})`;

const point = (latitude: string | number, longitude: string | number) =>
  readGeoPoint({ latitude: Number(latitude), longitude: Number(longitude) });

/** What a link says of the place itself, before what it only shows. */
const LINKS = [
  // Google: the pin of a place.
  new RegExp(`!3d(${NUMBER})!4d(${NUMBER})`),
  // OpenStreetMap's marker.
  new RegExp(`[?&]mlat=(${NUMBER})&mlon=(${NUMBER})`),
  // Google's and Apple's searches, places and directions; geo: links.
  new RegExp(
    `[?&](?:q|query|ll|sll|center|coordinate|destination|daddr)=(?:loc:)?${PAIR}`,
    'i',
  ),
  new RegExp(`^geo:${PAIR}`, 'i'),
  // Google's place and search paths, Kakao's links (…/link/map/a name,lat,lon).
  new RegExp(`/(?:place|search|dir)/${PAIR}`),
  new RegExp(`/link/(?:map|to|roadview)/(?:[^/]*,)?${PAIR}`),
  // What the map shows.
  new RegExp(`@${PAIR}`),
  new RegExp(`#map=[\\d.]+/(${NUMBER})/(${NUMBER})`),
];

const isLink = (text: string) => /^(?:https?:|geo:)/i.test(text);

/** One of the two: degrees, with minutes and seconds perhaps, and a letter on either side. */
const ONE =
  /([NSEW])?\s*([-+]?\d+(?:\.\d+)?)\s*(?:[°ºd:]\s*|\s+(?=\d))?(?:(\d+(?:\.\d+)?)\s*(?:['′’m:]\s*|\s+(?=\d))?(?:(\d+(?:\.\d+)?)\s*(?:["″”s]|'')?)?)?\s*([NSEW])?/i;

function readOne(text: string): { value: number; letter: string } | null {
  const match = new RegExp(`^\\s*${ONE.source}\\s*$`, 'i').exec(text);
  if (!match) return null;
  const [, before, degrees, minutes = '0', seconds = '0', after] = match;
  if (before && after) return null;
  if (Number(minutes) >= 60 || Number(seconds) >= 60) return null;
  const letter = (before ?? after ?? '').toUpperCase();
  const isBack = letter === 'S' || letter === 'W' || degrees.startsWith('-');
  const value =
    Math.abs(Number(degrees)) + Number(minutes) / 60 + Number(seconds) / 3600;
  return { value: isBack ? -value : value, letter };
}

/** Every way the text may part into two, the likeliest first. */
function parts(text: string): [string, string][] {
  const found: [string, string][] = [];
  const at = (mark: RegExp) => {
    const cut = text.split(mark);
    if (cut.length === 2) found.push([cut[0], cut[1]]);
  };
  at(/\s*[;,/]\s*/);
  // After the first one's letter, or before the second's.
  const after = /^(.*?\d.*?[NSEW])\s*(.*\d.*)$/i.exec(text);
  if (after) found.push([after[1], after[2]]);
  const before = /^([NSEW].*?\d.*?)\s*([NSEW].*)$/i.exec(text);
  if (before) found.push([before[1], before[2]]);
  const words = text.split(/\s+/);
  if (words.length % 2 === 0) {
    const half = words.length / 2;
    found.push([words.slice(0, half).join(' '), words.slice(half).join(' ')]);
  }
  return found;
}

/** The place a text says; null when it says none. */
export function readPlace(text: string): GeoPoint | null {
  let said = text.trim().replace(/^\(|\)$/g, '');
  if (!said) return null;
  if (isLink(said)) {
    try {
      said = decodeURIComponent(said);
    } catch {
      // Not encoded as links are: as it is.
    }
    for (const link of LINKS) {
      const match = link.exec(said);
      const place = match && point(match[1], match[2]);
      if (place) return place;
    }
    return null;
  }
  // 37,5665 126,9780 and 37,5665; 126,9780: commas that are points.
  const commas = /^([-+]?\d+),(\d+)\s*[;\s]\s*([-+]?\d+),(\d+)$/.exec(said);
  if (commas) said = `${commas[1]}.${commas[2]}, ${commas[3]}.${commas[4]}`;
  for (const [a, b] of parts(said)) {
    const first = readOne(a);
    const second = readOne(b);
    if (!first || !second) continue;
    const isEast = (letter: string) => letter === 'E' || letter === 'W';
    const isNorth = (letter: string) => letter === 'N' || letter === 'S';
    // Longitude first, when the letters say so.
    const turned = isEast(first.letter) || isNorth(second.letter);
    const [latitude, longitude] = turned ? [second, first] : [first, second];
    if (isEast(latitude.letter) || isNorth(longitude.letter)) continue;
    const place = point(latitude.value, longitude.value);
    if (place) return place;
  }
  return null;
}
