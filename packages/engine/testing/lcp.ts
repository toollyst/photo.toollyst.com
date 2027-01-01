// Lens profile files as Lens Profile Creator writes them, built from
// numbers: those of the two samples in Adobe's own description of the
// format ("Adobe Camera Model" 1.0, appendixes A and B), and any a test makes.

export type LcpModel = {
  f: number;
  middle?: [number, number];
  k: number[];
  lean?: [number, number];
  red?: number[];
  blue?: number[];
  /** The colors' own focal length, when it isn't the model's. */
  colorF?: number;
  vignetting?: number[];
};

export type LcpProfile = {
  lens?: string;
  make?: string;
  camera?: string;
  focal: number;
  /** An f-number. */
  aperture: number;
  distance?: number;
  /** The sensor format factor; none: for every camera. */
  crop?: number;
  raw?: boolean;
  size?: [number, number];
  fisheye?: boolean;
  model: LcpModel;
};

/** What is said as elements, or as attributes: programs write either. */
type Style = 'elements' | 'attributes';

const block = (
  name: string,
  values: Record<string, string | number | undefined>,
  style: Style,
  inside = '',
) => {
  const told = Object.entries(values).filter(
    ([, value]) => value !== undefined,
  );
  return style === 'elements'
    ? `<stCamera:${name} rdf:parseType="Resource">${told
        .map(([key, value]) => `<stCamera:${key}>${value}</stCamera:${key}>`)
        .join('')}${inside}</stCamera:${name}>`
    : `<stCamera:${name}><rdf:Description ${told
        .map(([key, value]) => `stCamera:${key}="${value}"`)
        .join(' ')}>${inside}</rdf:Description></stCamera:${name}>`;
};

const params = (name: string, values: readonly number[] = []) =>
  Object.fromEntries(values.map((value, i) => [`${name}${i + 1}`, value]));

/** An .lcp file of these profiles. */
export function lcpFile(
  profiles: readonly LcpProfile[],
  style: Style = 'elements',
): string {
  const items = profiles.map((each) => {
    const { model } = each;
    const [width, height] = each.size ?? [5616, 3744];
    const at = (f: number) => ({
      FocalLengthX: f,
      FocalLengthY: f,
      ImageXCenter: model.middle?.[0],
      ImageYCenter: model.middle?.[1],
    });
    const color = (name: string, terms?: readonly number[]) =>
      terms
        ? block(
            name,
            {
              ScaleFactor: terms[0],
              ...at(model.colorF ?? model.f),
              ...params('RadialDistortParam', terms.slice(1)),
            },
            style,
          )
        : '';
    const inside = block(
      each.fisheye ? 'FisheyeModel' : 'PerspectiveModel',
      {
        Version: 2,
        ...at(model.f),
        ...params('RadialDistortParam', model.k),
        ...params('TangentialDistortParam', model.lean),
      },
      style,
      color('ChromaticRedGreenModel', model.red) +
        color('ChromaticBlueGreenModel', model.blue) +
        (model.vignetting
          ? block(
              'VignetteModel',
              {
                ...at(model.f),
                ...params('VignetteModelParam', model.vignetting),
              },
              style,
            )
          : ''),
    );
    const values: Record<string, string | number | undefined> = {
      Make: each.make ?? 'Canon',
      Model: each.camera ?? 'Canon EOS-1Ds Mark III',
      Lens: each.lens,
      LensPrettyName: each.lens && `${each.make ?? 'Canon'} ${each.lens}`,
      ImageWidth: width,
      ImageLength: height,
      FocalLength: each.focal,
      ApertureValue: 2 * Math.log2(each.aperture),
      CameraRawProfile: each.raw ? 'True' : 'False',
      FocusDistance: each.distance ?? 2.4,
      SensorFormatFactor: each.crop,
    };
    const told = Object.entries(values).filter(([, v]) => v !== undefined);
    return style === 'elements'
      ? `<rdf:li rdf:parseType="Resource">${told
          .map(([key, value]) => `<stCamera:${key}>${value}</stCamera:${key}>`)
          .join('')}${inside}</rdf:li>`
      : `<rdf:li><rdf:Description ${told
          .map(([key, value]) => `stCamera:${key}="${value}"`)
          .join(' ')}>${inside}</rdf:Description></rdf:li>`;
  });
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:stCamera="http://ns.adobe.com/photoshop/1.0/camera-profile"><photoshop:CameraProfiles><rdf:Seq>${items.join('\n')}</rdf:Seq></photoshop:CameraProfiles></rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
}

/** Appendix A: a 50 mm at f/11 on a full frame. */
export const LCP_50: LcpProfile = {
  lens: 'EF50mm f/1.4 USM',
  focal: 50,
  aperture: 11,
  crop: 0.999143,
  model: {
    f: 1.380495,
    middle: [0.498668, 0.586185],
    k: [-0.129958, 0.168638, -0.085162],
    colorF: 1.380931,
    red: [1.000058, 0.000194, -0.003372, 0.009152],
    blue: [0.999951, -0.000426, 0.013032, -0.040909],
    vignetting: [-0.63667, 0, 0],
  },
};

/** Appendix B: a 15 mm fisheye at f/11. */
export const LCP_FISHEYE: LcpProfile = {
  lens: 'EF15mm f/2.8 Fisheye',
  focal: 15,
  aperture: 11,
  crop: 0.999143,
  fisheye: true,
  model: {
    f: 0.426179,
    middle: [0.495345, 0.504309],
    k: [-0.022551, -0.003229],
    colorF: 0.42614,
    red: [1.000237, 0.000501, -0.000574, 0.000227],
    blue: [1.000028, 0.000092, 0.000436, -0.000212],
    vignetting: [-0.053804, -0.011522, 0],
  },
};
