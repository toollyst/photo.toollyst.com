import { describe, expect, it } from 'vitest';

import { writtenColors } from '../../src/codecs/written-colors';

const said = (text: string) =>
  writtenColors(text).map(({ name, color }) => `${name} ${color}`);
const colors = (text: string) => writtenColors(text).map(({ color }) => color);

describe('the colors a web file says', () => {
  it('are a style sheet’s, each once, by the name of its variable', () => {
    expect(
      said(`
        /* #123123 was the old one */
        :root { --brand-500: #1E90FF; --gap: 8px; --font: Red Hat; }
        $accent: rgb(255 128 0);
        @muted: #eee;
        a:hover { color: #1e90ff !important; background: url(#abc123) tomato }
        #facade { border: 1px solid rgba(0, 0, 0, .5); color: transparent }
        .x { background: linear-gradient(90deg, #f00, hsl(120 100% 25%) 50%) }
      `),
    ).toEqual([
      'brand-500 #1e90ff',
      'accent #ff8000',
      'muted #eeeeee',
      '#FF6347 #ff6347',
      '#000000 #000000',
      '#FF0000 #ff0000',
      '#008000 #008000',
    ]);
  });

  it('are an SVG’s and a page’s: fills, sheets and styles, not ids, links or scripts', () => {
    expect(
      colors(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg">
        <style>.a{fill:#0af}</style>
        <linearGradient id="fade"><stop stop-color="gold"/></linearGradient>
        <path class="a" fill="url(#fade)" stroke='#333' style="flood-color:#123456"/>
        <use href="#bada55"/><text font-family="Red">blue</text></svg>`),
    ).toEqual(['#00aaff', '#ffd700', '#333333', '#123456']);
    expect(
      colors(`<!doctype html><meta name="theme-color" content="#abcdef">
        <script>const c = '#999999';</script><!-- <p style="color:#777777"> -->
        <body bgcolor="#fafafa"><p style="color: navy">#555555</p>`),
    ).toEqual(['#abcdef', '#fafafa', '#000080']);
  });

  it('are told in every way CSS has of saying them', () => {
    // Each as Chrome draws it.
    const one = (value: string) => colors(`a { color: ${value} }`)[0];
    expect(one('#abcd')).toBe('#aabbcc');
    expect(one('#11223380')).toBe('#112233');
    expect(one('#11223300')).toBeUndefined();
    expect(one('rgb(50%, 0%, 100%)')).toBe('#8000ff');
    expect(one('hsla(210, 100%, 56%, 0.9)')).toBe('#1f8fff');
    expect(one('hsb(0, 100%, 50%)')).toBe('#800000');
    expect(one('hwb(120 20% 40%)')).toBe('#339933');
    expect(one('lab(50 0 0)')).toBe('#777777');
    expect(one('oklch(0.7 0.15 250)')).toBe('#4ba3f7');
    expect(one('oklab(62.8% 0.225 0.126)')).toBe('#ff0000');
    expect(one('color(display-p3 0.9 0.4 0.3)')).toBe('#f85b42');
    expect(one('lch(60 40 30)')).toBe('#cf776f');
    expect(one('color(srgb-linear 0.2 0.5 0.1)')).toBe('#7cbc59');
    expect(one('color(srgb 1 0.5 0)')).toBe('#ff8000');
    expect(one('rgb(var(--r) 0 0)')).toBeUndefined();
    expect(said(':root { --primary: 222 47% 11% }')).toEqual([
      'primary #0f1729',
    ]);
  });

  it('are a list of them pasted, one a line or together', () => {
    expect(colors('#264653, #2a9d8f\n#e9c46a\nrebeccapurple\n')).toEqual([
      '#264653',
      '#2a9d8f',
      '#e9c46a',
      '#663399',
    ]);
    expect(
      said('- Night sky: #264653\n• gold\ntomato, rgb(0 128 0); Sand #e8d8b0'),
    ).toEqual([
      'Night sky #264653',
      '#FFD700 #ffd700',
      '#FF6347 #ff6347',
      '#008000 #008000',
      'Sand #e8d8b0',
    ]);
    expect(colors('A red letter about nothing.')).toEqual([]);
  });
});
