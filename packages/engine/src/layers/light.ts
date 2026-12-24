/**
 * Whether a layer brings in light past white (docs/build/items/E-09.md):
 * a merge that keeps the light of its shots, or pixels made of a picture
 * that had it (`bitmap.hdr`). A photo with one that shows is an HDR photo,
 * as one opened from a file with such light is; a photo made brighter than
 * white by an adjustment is not.
 */
export const bringsLight = ({
  kind,
  props,
}: {
  kind: string;
  props: Record<string, unknown>;
}): boolean =>
  kind === 'stack'
    ? props.mode === 'light' &&
      Array.isArray(props.photos) &&
      props.photos.length > 0
    : kind === 'bitmap' && props.hdr === true;
