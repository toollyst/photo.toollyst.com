import { bent } from '../../render/bent';
import { taken } from '../../render/breath';
import { personApart } from '../../render/models/person';
import type { LayerRenderer } from '../define';
import { allShape, type BodyShape, bodyBendSteps, ownShape } from './field';
import type { body } from './spec';

/**
 * The picture under the layer, the body moved by its settings, what is
 * behind it staying where it is. Longer legs move all there is beside them:
 * the ground they stand on is there too.
 */
export const renderBody: LayerRenderer<typeof body.props> = async (
  input,
  props,
  context,
) => {
  const { points, background, person, ...shape } = props;
  const { width, height } = input;
  const { check } = context;
  const live = () => {
    check();
    return true;
  };
  const bendOf = (by: BodyShape) =>
    taken(bodyBendSteps(points, by, width, height), live);
  const by = { sharp: true };
  const apart = background && person;
  const whole = await bendOf(apart ? allShape(shape) : shape);
  const own = apart ? await bendOf(ownShape(shape)) : null;
  let picture: ImageBitmap | OffscreenCanvas = input;
  if (own) {
    const who = await personApart(input, input, person, own.box, context);
    picture = await bent(input, own.field, by, check, own.box, who);
  }
  if (whole) {
    picture = await bent(picture, whole.field, by, check, whole.box);
  }
  return picture;
};
