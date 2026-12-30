import {
  addPiece,
  type HeldTool,
  registerTools,
  type ToolStageProps,
  usePhotoStore,
  usePieces,
} from '@photo/editor';
import {
  EDITOR_FORMS,
  EDITOR_PARTS,
  EDITOR_TOOLS,
  featureForm,
  type OwnPart,
  registerFeatureForms,
  registerOwnParts,
} from '@photo/editor-beginner';
import { Slider } from '@photo/ui/components/slider';
import { FlaskConicalIcon } from 'lucide-react';
import { useState } from 'react';

function TestOptions() {
  const [value, setValue] = useState(10);
  return (
    <Slider
      aria-label="Test option"
      value={[value]}
      onValueChange={(next) => setValue([next].flat()[0])}
    />
  );
}

/** A press on the photo is a piece, waiting for Done. */
function TestStage({ photoId }: ToolStageProps) {
  const pieces = usePieces(photoId);
  return (
    <button
      type="button"
      aria-label="Test stage"
      data-pieces={pieces.length}
      className="absolute inset-0"
      onClick={() => addPiece(photoId, {})}
    />
  );
}

const testTool: HeldTool = {
  kind: 'held',
  id: 'test',
  name: 'Test tool',
  group: 'measure',
  icon: FlaskConicalIcon,
  keys: ['y'],
  on: 'photo',
  Options: TestOptions,
  Stage: TestStage,
  finish: (photoId) =>
    usePhotoStore.getState().insertStep(photoId, 'layer:vignette', 0),
};

const testPart: OwnPart = {
  id: 'test-part',
  when: (step) => step.toolId === 'layer:vignette',
  omit: ['amount'],
  Part: ({ photo, step }) => (
    <Slider
      aria-label="Test part"
      min={-100}
      max={100}
      value={[Number(step.values.amount ?? 0)]}
      onValueChange={(next) =>
        usePhotoStore
          .getState()
          .editStepProp(photo.id, step.id, 'layer.amount', [next].flat()[0])
      }
    />
  ),
};

/**
 * One more tool, one more feature that asks for something first and one more
 * part of a thing's own, a line each, for the tests of what each gets by it
 * (test builds only, on a page that sets `__photoTestParts`).
 */
export function registerTestParts() {
  registerTools([...EDITOR_TOOLS, testTool]);
  registerOwnParts([testPart, ...EDITOR_PARTS]);
  registerFeatureForms([
    // In place of the feature's own, which is an editor's like any other.
    ...EDITOR_FORMS.filter(({ id }) => id !== 'canvas-size'),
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
}
