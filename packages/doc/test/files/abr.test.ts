import {
  type AbrObject,
  abrFile,
  ang,
  oldAbrFile,
  prc,
  pxl,
} from '@photo/test-assets/abr';
import { readAbr } from 'ag-psd';
import { describe, expect, it } from 'vitest';

import { type AbrFile, brushesOfAbr, oldAbr, tipsOfAbr } from '../../src';

const picture = (width: number, height: number) => ({
  width,
  height,
  data: Uint8Array.from({ length: width * height }, (_, i) => (i * 37) % 256),
});
const LEAF = { id: 'leaf-1', ...picture(9, 5) };
const PAPER = { id: 'paper-1', ...picture(8, 4) };

const dynamics = (jitter: number, control = 0, steps = 25): AbrObject => ({
  is: 'brVr',
  bVTy: control,
  fStp: steps,
  jitter: prc(jitter),
  'Mnm ': prc(0),
});
const round: AbrObject = {
  is: 'computedBrush',
  Dmtr: pxl(40),
  Hrdn: prc(30),
  Angl: ang(20),
  Rndn: prc(60),
  Spcn: prc(12),
  Intr: true,
  flipX: false,
  flipY: false,
};
const leaf: AbrObject = {
  is: 'sampledBrush',
  Dmtr: pxl(300),
  Angl: ang(-30),
  Rndn: prc(100),
  'Nm  ': 'Leaf tip',
  Spcn: prc(80),
  Intr: true,
  flipX: true,
  flipY: false,
  sampledData: 'leaf-1',
};
const bare = { Spcn: prc(25), Wtdg: false, Nose: false, useBrushSize: true };

const read = (brushes: AbrObject[]) =>
  brushesOfAbr(
    readAbr(
      abrFile({ brushes, tips: [LEAF], patterns: [PAPER] }),
    ) as unknown as AbrFile,
  );

describe('Photoshop’s brushes', () => {
  it('come with their tip, how wide they are and how close they lie', () => {
    const [soft, leaves] = read([
      { is: 'brushPreset', 'Nm  ': 'Soft', Brsh: round, ...bare },
      { is: 'brushPreset', 'Nm  ': 'Leaves', Brsh: leaf, ...bare },
    ]);
    expect(soft).toEqual({
      name: 'Soft',
      size: 40,
      brush: { hardness: 30, roundness: 60, angle: -20, spacing: 12 },
      left: [],
    });
    expect(leaves).toMatchObject({
      name: 'Leaves',
      size: 300,
      brush: { angle: 30, spacing: 80, flipX: true },
      tip: { width: 9, height: 5 },
      left: [],
    });
    expect(leaves.tip?.data).toEqual(LEAF.data);
  });

  it('vary, scatter, take a texture and a second tip as they did', () => {
    const [all] = read([
      {
        is: 'brushPreset',
        'Nm  ': 'All',
        Brsh: leaf,
        ...bare,
        Wtdg: true,
        useTipDynamics: true,
        szVr: dynamics(40, 2),
        minimumDiameter: prc(15),
        tiltScale: prc(200),
        angleDynamics: dynamics(100, 6),
        roundnessDynamics: dynamics(0),
        minimumRoundness: prc(25),
        flipX: true,
        flipY: false,
        brushProjection: false,
        useScatter: true,
        'Cnt ': 3,
        bothAxes: true,
        countDynamics: dynamics(20),
        scatterDynamics: dynamics(250),
        useTexture: true,
        Txtr: { is: 'Ptrn', 'Nm  ': 'Paper', Idnt: 'paper-1' },
        textureBlendMode: { enum: ['BlnM', 'subtract'] },
        textureDepth: prc(70),
        minimumDepth: prc(0),
        textureDepthDynamics: dynamics(10),
        textureScale: prc(150),
        InvT: true,
        textureBrightness: 20,
        textureContrast: -10,
        dualBrush: {
          is: 'dualBrush',
          useDualBrush: true,
          Flip: false,
          Brsh: { ...round, Dmtr: pxl(60) },
          BlnM: { enum: ['BlnM', 'Drkn'] },
          useScatter: true,
          Spcn: prc(45),
          'Cnt ': 2,
          bothAxes: false,
          countDynamics: dynamics(0),
          scatterDynamics: dynamics(120),
        },
        useColorDynamics: true,
        clVr: dynamics(35),
        'H   ': prc(5),
        Strt: prc(6),
        Brgh: prc(7),
        purity: prc(-20),
        colorDynamicsPerTip: true,
        usePaintDynamics: true,
        prVr: dynamics(9),
        opVr: dynamics(8, 2),
        wtVr: dynamics(0),
        mxVr: dynamics(0),
        toolOptions: {
          is: '_',
          flow: 60,
          Opct: 80,
          'Md  ': { enum: ['BlnM', 'Mltp'] },
        },
      },
    ]);
    expect(all.brush).toEqual({
      angle: 30,
      spacing: 80,
      flipX: true,
      wetEdges: true,
      sizeJitter: 40,
      minSize: 15,
      pressureSize: true,
      angleJitter: 100,
      follow: true,
      flipXJitter: true,
      scatter: 250,
      scatterBoth: true,
      count: 3,
      textureDepth: 70,
      textureDepthJitter: 10,
      textureInvert: true,
      textureBrightness: 20,
      textureContrast: -10,
      textureMode: 'subtract',
      dual: true,
      dualSize: 20,
      dualSpacing: 45,
      dualCount: 2,
      dualScatter: 120,
      dualBlend: 'darken',
      colorJitter: 35,
      hueJitter: 5,
      saturationJitter: 6,
      brightnessJitter: 7,
      purity: -20,
      opacityJitter: 8,
      flowJitter: 9,
      pressureOpacity: true,
      flow: 60,
      opacity: 80,
      blend: 'multiply',
    });
    expect(all.grain).toEqual({
      picture: { width: 8, height: 4, data: PAPER.data },
      wide: 12,
    });
    expect(all.left).toEqual(['count']);
  });

  it('say what of them couldn’t come', () => {
    const [bristles] = read([
      {
        is: 'brushPreset',
        'Nm  ': 'Fan',
        Brsh: {
          is: 'dBrush',
          'Shp ': 4,
          Angl: ang(0),
          Dmtr: pxl(25),
          Dnst: prc(10),
          Lngt: prc(10),
          clumping: prc(0),
          thickness: prc(1),
          stiffness: prc(1),
          physics: true,
          Spcn: prc(2),
          Intr: true,
          flipX: false,
          flipY: false,
        },
        ...bare,
        useTexture: true,
        Txtr: { is: 'Ptrn', 'Nm  ': 'Gone', Idnt: 'gone' },
        textureBlendMode: { enum: ['BlnM', 'Mltp'] },
        textureDepth: prc(70),
        minimumDepth: prc(0),
        textureDepthDynamics: dynamics(0),
        textureScale: prc(100),
        InvT: false,
        textureBrightness: 0,
        textureContrast: 0,
      },
    ]);
    expect(bristles).toMatchObject({ name: 'Fan', size: 25 });
    expect(bristles.left).toEqual(['bristles', 'texture']);
    expect(bristles.brush.texture).toBeUndefined();
  });

  it('are read from the oldest files, packed rows and all', () => {
    const ink = { name: 'Ink é', ...picture(200, 3) };
    ink.data.fill(200, 20, 180);
    const [round, tip] = oldAbr(oldAbrFile(2, [ink])) ?? [];
    expect(round).toEqual({
      name: 'Brush 1',
      size: 24,
      brush: { spacing: 30, roundness: 50, angle: -45, hardness: 80 },
      left: [],
    });
    expect(tip).toMatchObject({
      name: 'Ink é',
      size: 200,
      brush: { spacing: 40 },
    });
    expect(tip.tip?.data).toEqual(ink.data);
    expect(oldAbr(oldAbrFile(1, [ink]))?.[1].name).toBe('Brush 2');
    expect(oldAbr(abrFile({ brushes: [] }))).toBeNull();
  });

  it('come as their pictures alone where nothing else can be told', () => {
    const file = abrFile({ brushes: null, tips: [LEAF, PAPER] });
    expect(tipsOfAbr(file)).toMatchObject([
      { name: 'Brush 1', size: 9, tip: { width: 9, height: 5 } },
      { name: 'Brush 2', size: 8, tip: { width: 8, height: 4 } },
    ]);
    expect(tipsOfAbr(file)[1].tip?.data).toEqual(PAPER.data);
  });
});
