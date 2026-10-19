import {
  type ColorGrading,
  colorGrading as gradePixels,
  isNeutralGrading,
} from '../../adjust/color-grading';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { colorGrading, GRADE_RANGES } from './spec';

type Props = Parameters<LayerRenderer<typeof colorGrading.props>>[1];

const gradeOf = (props: Props, range: (typeof GRADE_RANGES)[number]['id']) => ({
  hue: props[`${range}Hue`],
  saturation: props[`${range}Saturation`],
  luminance: props[`${range}Luminance`],
});

export const renderColorGrading: LayerRenderer<typeof colorGrading.props> = (
  input,
  props,
) => {
  const grading: ColorGrading = {
    shadows: gradeOf(props, 'shadows'),
    midtones: gradeOf(props, 'midtones'),
    highlights: gradeOf(props, 'highlights'),
    global: gradeOf(props, 'global'),
    blending: props.blending,
    balance: props.balance,
  };
  if (isNeutralGrading(grading)) return input;
  return withPixels(input, (data) => gradePixels(data, grading));
};
