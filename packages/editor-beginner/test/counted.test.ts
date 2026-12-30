import { expect, it } from 'vitest';

import { counted } from '../src/shared/lib/counted';

it('reads a number, or a small sum with the one that was there', () => {
  const read = (text: string) => counted(text, 200);
  expect(read('120')).toBe(120);
  expect(read(' -20.5 ')).toBe(-20.5);
  expect(read('+20')).toBe(220);
  expect(read('*2')).toBe(400);
  expect(read('/4')).toBe(50);
  expect(read('120+30')).toBe(150);
  expect(read('200 - 45')).toBe(155);
  expect(read('100×1.5')).toBe(150);
  expect(read('50%')).toBe(100);
  for (const none of ['', ' ', 'abc', '1/0', '1+', '2+2+2']) {
    expect(read(none)).toBeNull();
  }
});
