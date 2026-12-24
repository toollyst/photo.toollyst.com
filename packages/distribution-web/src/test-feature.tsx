import { featureForm, registerFeatureForms } from '@photo/editor-beginner';
import { Slider } from '@photo/ui/components/slider';

/**
 * A feature that asks for something first, for the tests of the way there
 * (test builds only, on a page that sets `__photoTestFeature`): none of the
 * app's own has its form yet.
 */
export const registerTestFeature = () =>
  registerFeatureForms([
    featureForm({
      id: 'canvas-size',
      start: ({ source }) => ({ width: source.width, height: source.height }),
      Form: ({ value, onChange }) => (
        <Slider
          aria-label="Test width"
          min={1}
          max={2000}
          value={[value.width]}
          onValueChange={(width) =>
            onChange({ ...value, width: [width].flat()[0] })
          }
        />
      ),
    }),
  ]);
