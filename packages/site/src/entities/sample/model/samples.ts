import { msg } from '@photo/editor/i18n';

import type { Sample } from './types';

/**
 * What Claude made in the desktop app, step by step, as it was recorded
 * (docs/samples.md). Each step's picture is `photo/replays/<id>/NN.webp` in
 * the assets repository. Made from the recordings; the words are as said.
 */
export const SAMPLES: readonly Sample[] = [
  {
    id: 'rooftop',
    title: msg('Rooftop party poster'),
    request: msg(
      'Turn this into a poster for our rooftop party, Friday 24 Oct at 7 PM, Saigon.',
    ),
    width: 864,
    height: 1080,
    widest: 0.8,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening your rooftop photo.'),
        tool: 'open_file',
      },
      {
        name: msg('Crop 4:5'),
        say: msg(
          'A 4:5 poster frame first. I keep the open sky for the title and the crowd under the canopy.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Warmer evening light'),
        say: msg(
          'The light is already golden. I warm it a little more and lift the colors, so it feels like the party starts at sunset.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Title: Rooftop Party'),
        say: msg("Now the party's name, big, up in the open sky."),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check: title on the sky'),
        say: msg(
          'Checked it: the cream title nearly vanishes into the bright sky.',
        ),
        tool: 'check',
      },
      {
        name: msg('Shade from the top'),
        say: msg(
          'A dark shade from the top of the sky, so a light title can read on it.',
        ),
        tool: 'add_layer · gradient',
      },
      {
        name: msg('Shade falls from the top'),
        say: msg(
          'It came in from the side. I turn it to fall straight from the top and soften it, so the skyline still glows.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Shade under the title'),
        say: msg(
          'The shade went on top of the title. I move it under, so the name sits on the dark.',
        ),
        tool: 'move',
      },
      {
        name: msg('Date: Friday 24 Oct, 7 PM'),
        say: msg(
          'The date under it, small and calm, in the warm color of the canopy.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Place: Saigon'),
        say: msg("And the city, a touch bigger, in the title's cream."),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check again: all clear'),
        say: msg(
          'Checked once more: the title reads now, and nothing touches the edges. Done.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'spring-menu',
    title: msg('Spring menu card'),
    request: msg(
      'A spring menu card for our café: five dishes with prices, warm and simple.',
    ),
    width: 1080,
    height: 720,
    widest: 1.5,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg(
          'Opening the table photo: flowers and a wooden bowl on the left, utensils on the right.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Softer, warmer light'),
        say: msg(
          'Lifting the light a little and warming it, so it reads as a spring morning.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('A paper card for the menu'),
        say: msg(
          'A cream card over the busy right side, where the menu will sit. The flowers stay in view.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('Title: Spring Menu'),
        say: msg('The title in a soft serif, dark brown like the wood.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Five dishes'),
        say: msg('The five dishes, one per line, with room between them.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Prices'),
        say: msg('Prices in their own column on the right, on the same lines.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the card'),
        say: msg(
          'Checking the card: everything fits, but the light green prices are a little faint on the paper.',
        ),
        tool: 'check',
      },
      {
        name: msg('Deeper green prices'),
        say: msg('A deeper green so the prices read as clearly as the dishes.'),
        tool: 'set_values',
      },
      {
        name: msg('Check again'),
        say: msg(
          'Checked again: every line reads clearly and nothing spills off the card.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'autumn-sale',
    title: msg('Autumn sale story'),
    request: msg(
      'An Instagram story for our autumn sale: 30% off everything this weekend.',
    ),
    width: 608,
    height: 1080,
    widest: 1.5,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening the leaves photo from the folder you gave me.'),
        tool: 'open_file',
      },
      {
        name: msg('Crop to a story'),
        say: msg(
          'A tall 9:16 story frame, centred on the big orange maple leaf.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Richer colour'),
        say: msg('A little more warmth and colour so the leaves glow.'),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Shade for the words'),
        say: msg(
          'A dark shade rising from the bottom, so the sale words can sit on the busy leaves.',
        ),
        tool: 'add_layer · gradient',
      },
      {
        name: msg('The offer: 30% off'),
        say: msg(
          'The offer itself, big and cream-coloured, in the darker lower half.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Autumn sale'),
        say: msg('What it is, in small spaced letters above the offer.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('When: this weekend'),
        say: msg(
          'When, right under the offer: this weekend only, on everything.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the story'),
        say: msg('Checking the story: are the words readable on the leaves?'),
        tool: 'check',
      },
      {
        name: msg('Story size'),
        say: msg(
          'The crop is only 600 px wide; stories are 1080 × 1920, so I resized it to that. The words are drawn at the new size, so they stay sharp.',
        ),
        tool: 'add_layer · resize',
      },
      {
        name: msg('Check again'),
        say: msg(
          'Checked at full size: 1080 × 1920, every line readable, nothing near the edges.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'portrait',
    title: msg('Moody black-and-white portrait'),
    request: msg(
      'Make this portrait black and white and moody, but keep the face soft and bright.',
    ),
    width: 720,
    height: 1080,
    widest: 0.667,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg(
          'Opening the portrait. Hard window light from the left, a warm wall behind.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Black & white, skin kept light'),
        say: msg(
          'Black and white, choosing how light each color turns. Skin is mostly red and yellow, so I lift those and the face stays bright.',
        ),
        tool: 'add_layer · black-white',
      },
      {
        name: msg('Deeper shadows, calmer window'),
        say: msg(
          'For the mood: the bright window comes down, and the shadow side of the room goes deeper.',
        ),
        tool: 'add_layer · tone',
      },
      {
        name: msg('Edges fall away'),
        say: msg('A soft vignette, so the eye goes to the face first.'),
        tool: 'add_layer · vignette',
      },
      {
        name: msg('Look closer at the face'),
        say: msg(
          'A closer look at the face: the skin stays light and smooth, the glasses keep their edge.',
        ),
        tool: 'render_photo',
      },
    ],
  },
  {
    id: 'ring-logo',
    title: msg('Bakery ring logo'),
    request: msg(
      'A round logo for our bakery, Hearth & Crumb: simple, and it has to work in one colour.',
    ),
    width: 1080,
    height: 1080,
    widest: 1.0,
    steps: [
      {
        name: msg('A blank square'),
        say: msg(
          'A 1080 × 1080 square on warm cream, the colour of flour and paper bags.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('The ring'),
        say: msg(
          'One bold ring in dark brown: the shape people will remember.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('A fine inner ring'),
        say: msg('A thin ring just inside, like the edge of a stamp.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('The name'),
        say: msg('The name across the middle in a warm serif.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('A small star above'),
        say: msg(
          'A small eight-point star above the name, a spark from the oven.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('What it is'),
        say: msg('BAKERY in small spaced capitals under the name.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the logo'),
        say: msg(
          'Checking the logo: everything inside the ring, nothing touching, clear contrast.',
        ),
        tool: 'check',
      },
      {
        name: msg('As a vector file'),
        say: msg(
          'Saved as SVG: the rings, the star and the lettering are all vector shapes, so a printer can scale it to any size in one colour.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'jazz-ticket',
    title: msg('Jazz night ticket'),
    request: msg(
      'A ticket for our jazz night at The Blue Room: Friday 14 November, doors at 8, £12, with a tear-off stub.',
    ),
    width: 1080,
    height: 410,
    widest: 2.634,
    steps: [
      {
        name: msg('A ticket-shaped canvas'),
        say: msg(
          'A long 2000 × 760 canvas in deep night blue, the shape of a ticket.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('A gold record'),
        say: msg(
          'A gold disc on the right of the main part, like a record or a spotlight: the one picture the ticket needs.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg("The record's grooves"),
        say: msg(
          'A thin dark ring for the grooves, so the disc starts to read as a record.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('The centre hole'),
        say: msg(
          "A small hole in the middle, in the ticket's blue, finishes the record.",
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('Title: Jazz Night'),
        say: msg('The title big on the left in tall cream capitals.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Where'),
        say: msg('The venue under the title, in gold to tie it to the record.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('When'),
        say: msg('The day and the doors on one line below.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Try to line up the left edge'),
        say: msg(
          "The venue line starts further in. Align says the three boxes already share a left edge, so the gap is inside the venue's box.",
        ),
        tool: 'align',
      },
      {
        name: msg('Fit the box to the words'),
        say: msg(
          "The venue's letters sat centred in a box wider than they are; narrowing the box to the words brings them to the shared edge.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('The tear line'),
        say: msg('A dotted line across the ticket where the stub tears off.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('The price on the stub'),
        say: msg(
          'The price big on the stub, in gold, so the door staff see it at a glance.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Admit one'),
        say: msg(
          'ADMIT ONE under the price, small and spaced, as tickets say it.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the ticket'),
        say: msg(
          'Checking the ticket: words readable, nothing crossing the tear line or the edges.',
        ),
        tool: 'check',
      },
    ],
  },
];
