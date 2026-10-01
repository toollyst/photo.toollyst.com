import { describe, expect, it } from 'vitest';

import type { Settings } from '../src';

export function settingsContract(name: string, make: () => Settings) {
  describe(`${name}: Settings`, () => {
    it('finds nothing under a key never set', () => {
      expect(make().get('toollyst:nothing')).toBeNull();
    });

    it('gives back what was set, in place of what was there', () => {
      const settings = make();
      settings.set('toollyst:view', 'pro');
      settings.set('toollyst:view', 'quick');
      expect(settings.get('toollyst:view')).toBe('quick');
    });

    it('forgets a removed key, and removing nothing is fine', () => {
      const settings = make();
      settings.set('toollyst:tour', 'seen');
      settings.remove('toollyst:tour');
      settings.remove('toollyst:tour');
      expect(settings.get('toollyst:tour')).toBeNull();
    });
  });
}
