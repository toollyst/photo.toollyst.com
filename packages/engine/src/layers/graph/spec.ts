import { prop } from '../../schema';
import { defineLayer } from '../define';
import { TEXT_FONTS } from '../text/spec';
import { graphVector } from './vector';

const is =
  (...types: string[]) =>
  (values: Record<string, unknown>) =>
    types.includes(String(values.graph));

const cartesian = is(
  'column',
  'stacked-column',
  'bar',
  'stacked-bar',
  'line',
  'area',
  'scatter',
  'radar',
);
const columns = is('column', 'stacked-column', 'bar', 'stacked-bar');
const pointed = is('line', 'radar');
const pictured = (values: Record<string, unknown>) =>
  columns(values) && !!values.design;
const outlined = (values: Record<string, unknown>) =>
  values.outline !== 'transparent' &&
  is('column', 'stacked-column', 'bar', 'stacked-bar', 'area', 'pie')(values);

export const GRAPH_LEGENDS = [
  { value: 'none', label: 'None' },
  { value: 'right', label: 'Right' },
  { value: 'left', label: 'Left' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'ends', label: 'At the lines' },
] as const;

export const graph = defineLayer({
  kind: 'graph',
  label: 'Graph',
  description:
    'Draws a graph from a table of numbers, as Illustrator’s graph tools do: columns, stacked columns, bars, stacked bars, lines, areas, a scatter, pies or a radar, with a value axis, a legend and the numbers written on it.',
  role: 'pixel',
  content: true,
  vector: graphVector,
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    graph: prop.select({
      label: 'Graph type',
      default: 'column',
      options: [
        { value: 'column', label: 'Column' },
        { value: 'stacked-column', label: 'Stacked column' },
        { value: 'bar', label: 'Bar' },
        { value: 'stacked-bar', label: 'Stacked bar' },
        { value: 'line', label: 'Line' },
        { value: 'area', label: 'Area' },
        { value: 'scatter', label: 'Scatter' },
        { value: 'pie', label: 'Pie' },
        { value: 'radar', label: 'Radar' },
      ],
    }),
    data: prop.text({
      label: 'Data',
      hint: 'A table, as a spreadsheet copies it (tabs, commas or semicolons): the first row names the series, the first column the categories. Quoted cells are names. A scatter takes two columns per series, x then y; a pie is drawn for each row.',
      default: ',2025,2026\nQ1,12,15\nQ2,18,21\nQ3,9,14\nQ4,22,26',
      multiline: true,
      maxLength: Number.POSITIVE_INFINITY,
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0.15, y: 0.15, width: 0.7, height: 0.7, rotation: 0 },
    }),
    colors: prop.text({
      label: 'Series colors',
      hint: 'Hex colors for the series in turn, e.g. #3b6fd4 #e8833a. Empty: the graph’s own colors.',
      default: '',
      maxLength: Number.POSITIVE_INFINITY,
    }),
    legend: prop.select({
      label: 'Legend',
      hint: 'Where the series are named. At the lines: each where its line or area ends, in its color.',
      default: 'right',
      options: GRAPH_LEGENDS,
    }),
    labels: prop.boolean({
      label: 'Category names',
      default: true,
    }),
    values: prop.boolean({
      label: 'Show values',
      hint: 'Writes each number at its column, point or wedge; a pie’s as a percentage.',
      default: false,
    }),
    design: prop.text({
      label: 'Picture in its columns',
      hint: 'The stepId or layer id of the layer each column is made of, usually a hidden one; one for each series, apart by ";", or one for all. Change that layer and the graph changes.',
      default: '',
      maxLength: 2000,
      visible: () => false,
    }),
    designFit: prop.select({
      label: 'How it fills a column',
      default: 'repeat',
      options: [
        { value: 'repeat', label: 'Stacked' },
        { value: 'stretch', label: 'Stretched' },
        { value: 'scale', label: 'Grown' },
        { value: 'slide', label: 'Stretched at one place' },
      ],
      visible: pictured,
    }),
    designEach: prop.number({
      label: 'Each stands for',
      hint: 'How much one of a stack counts; 0 makes each as wide as its column.',
      default: 0,
      min: 0,
      max: Number.POSITIVE_INFINITY,
      visible: (values) => pictured(values) && values.designFit === 'repeat',
    }),
    designSlide: prop.number({
      label: 'Stretched at',
      hint: 'How far up the picture it is stretched; the rest keeps its shape.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => pictured(values) && values.designFit === 'slide',
    }),
    designTint: prop.boolean({
      label: 'In each series’ color',
      default: false,
      visible: pictured,
    }),
    prefix: prop.text({
      label: 'Prefix',
      hint: 'Written before the numbers of the value axis and the values, e.g. $.',
      default: '',
      maxLength: Number.POSITIVE_INFINITY,
      visible: (values) => values.graph !== 'pie',
    }),
    suffix: prop.text({
      label: 'Suffix',
      hint: 'Written after the numbers of the value axis and the values, e.g. %.',
      default: '',
      maxLength: Number.POSITIVE_INFINITY,
      visible: (values) => values.graph !== 'pie',
    }),
    thousands: prop.boolean({
      label: 'Thousands separator',
      hint: 'Writes 1,200 for 1200.',
      default: true,
      visible: (values) => values.graph !== 'pie',
    }),
    axisAuto: prop.boolean({
      label: 'Calculate axis',
      hint: 'Off: the value axis runs from Axis minimum to Axis maximum.',
      default: true,
      visible: cartesian,
    }),
    axisMin: prop.number({
      label: 'Axis minimum',
      default: 0,
      min: -1e9,
      max: 1e9,
      visible: (values) => cartesian(values) && values.axisAuto === false,
    }),
    axisMax: prop.number({
      label: 'Axis maximum',
      default: 100,
      min: -1e9,
      max: 1e9,
      visible: (values) => cartesian(values) && values.axisAuto === false,
    }),
    divisions: prop.number({
      label: 'Divisions',
      hint: 'How many steps the value axis is marked in (about as many when calculated).',
      default: 5,
      min: 1,
      max: 20,
      step: 1,
      slider: true,
      visible: cartesian,
    }),
    grid: prop.boolean({
      label: 'Grid lines',
      default: true,
      visible: cartesian,
    }),
    columnWidth: prop.number({
      label: 'Column width',
      hint: 'How much of its share of the cluster each column fills.',
      default: 90,
      min: 1,
      max: 100,
      unit: '%',
      slider: true,
      visible: columns,
    }),
    clusterWidth: prop.number({
      label: 'Cluster width',
      hint: 'How much of a category’s room its columns fill together.',
      default: 80,
      min: 1,
      max: 100,
      unit: '%',
      slider: true,
      visible: columns,
    }),
    lineWidth: prop.number({
      label: 'Line width',
      hint: 'A share of the graph’s shorter side.',
      default: 0.8,
      min: 0.1,
      max: 5,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: pointed,
    }),
    markers: prop.boolean({
      label: 'Mark data points',
      default: true,
      visible: pointed,
    }),
    connect: prop.boolean({
      label: 'Connect data points',
      default: true,
      visible: pointed,
    }),
    sort: prop.select({
      label: 'Sort wedges',
      default: 'none',
      options: [
        { value: 'none', label: 'None' },
        { value: 'all', label: 'Largest first' },
        { value: 'first', label: 'As the first pie' },
      ],
      visible: is('pie'),
    }),
    wedgeNames: prop.boolean({
      label: 'Names in wedges',
      hint: 'Writes the series’ names in the wedges, in place of a legend.',
      default: false,
      visible: is('pie'),
    }),
    font: prop.select({
      label: 'Font',
      default: 'g:Inter',
      options: TEXT_FONTS,
      search: true,
      preview: 'font',
    }),
    fontSize: prop.number({
      label: 'Text size',
      hint: 'A share of the graph’s shorter side.',
      default: 4,
      // Any size, as type (RT-139; was 1–15); the slider runs 1–15.
      min: 0.001,
      max: Number.POSITIVE_INFINITY,
      sliderMin: 1,
      sliderMax: 15,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
    textColor: prop.color({
      label: 'Text color',
      default: '#333333',
    }),
    gridColor: prop.color({
      label: 'Grid color',
      default: '#d9d9d9',
      visible: cartesian,
    }),
    background: prop.color({
      label: 'Background',
      default: 'transparent',
      alpha: true,
    }),
    outline: prop.color({
      label: 'Outline color',
      default: 'transparent',
      alpha: true,
      visible: is(
        'column',
        'stacked-column',
        'bar',
        'stacked-bar',
        'area',
        'pie',
      ),
    }),
    outlineWidth: prop.number({
      label: 'Outline width',
      hint: 'A share of the graph’s shorter side.',
      default: 0.4,
      min: 0.1,
      max: 3,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: outlined,
    }),
  },
});
